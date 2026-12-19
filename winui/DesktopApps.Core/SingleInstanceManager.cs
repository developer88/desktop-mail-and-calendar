using System;
using System.IO;
using System.IO.Pipes;
using System.Threading;
using System.Threading.Tasks;

namespace DesktopApps.Core;

public sealed class SingleInstanceManager : IDisposable
{
    internal const int MaxPipePayloadChars = 64 * 1024;
    private readonly Mutex _mutex;
    private readonly bool _isPrimary;
    private readonly DesktopAppConfig _config;
    private readonly int _ownerThreadId;
    private CancellationTokenSource? _cts;

    public event Action<string[]>? ActivationReceived;

    private SingleInstanceManager(DesktopAppConfig config, Mutex mutex, bool isPrimary)
    {
        _config = config;
        _mutex = mutex;
        _isPrimary = isPrimary;
        _ownerThreadId = Environment.CurrentManagedThreadId;
    }

    public bool IsPrimary => _isPrimary;

    public static SingleInstanceManager CreateIsolatedForHarness(DesktopAppConfig config)
    {
        var mutex = new Mutex(true, $"Local\\Harness_{Guid.NewGuid():N}", out _);
        return new SingleInstanceManager(config, mutex, isPrimary: true);
    }

    public static SingleInstanceManager TryAcquire(DesktopAppConfig config, string[] args)
    {
        var mutex = new Mutex(true, config.MutexName, out var createdNew);
        var manager = new SingleInstanceManager(config, mutex, createdNew);

        if (!createdNew)
        {
            TryForwardArgsToPrimary(config.PipeName, args);
        }

        return manager;
    }

    public void StartListening()
    {
        if (!_isPrimary) return;
        _cts = new CancellationTokenSource();
        var token = _cts.Token;

        Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    await using var server = new NamedPipeServerStream(
                        _config.PipeName,
                        PipeDirection.In,
                        1,
                        PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);

                    await server.WaitForConnectionAsync(token);
                    using var reader = new StreamReader(server);
                    var payload = await ReadBoundedAsync(reader, MaxPipePayloadChars, token);
                    if (payload is null) continue;
                    var args = string.IsNullOrEmpty(payload)
                        ? Array.Empty<string>()
                        : payload.Split('\n', StringSplitOptions.RemoveEmptyEntries);
                    ActivationReceived?.Invoke(args);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch
                {
                    try
                    {
                        await Task.Delay(250, token);
                    }
                    catch (OperationCanceledException)
                    {
                        break;
                    }
                }
            }
        }, token);
    }

    public static async Task<string?> ReadBoundedAsync(TextReader reader, int maxChars, CancellationToken token)
    {
        var buffer = new char[4096];
        var total = 0;
        var sb = new System.Text.StringBuilder();
        while (true)
        {
            var toRead = Math.Min(buffer.Length, (maxChars - total) + 1);
            if (toRead <= 0) return null;
            var read = await reader.ReadAsync(buffer.AsMemory(0, toRead), token);
            if (read == 0) break;
            total += read;
            if (total > maxChars)
            {
                return null;
            }
            sb.Append(buffer, 0, read);
        }
        return sb.ToString();
    }

    private static void TryForwardArgsToPrimary(string pipeName, string[] args)
    {
        try
        {
            // Grant foreground activation rights to the already-running primary instance
            // before forwarding (e.g., when launched by Explorer on .ics / mailto: / webcal:).
            if (OperatingSystem.IsWindows())
            {
                Win32InteropHelper.AllowSetForegroundWindow(Win32InteropHelper.ASFW_ANY);
            }

            using var client = new NamedPipeClientStream(".", pipeName, PipeDirection.Out, PipeOptions.CurrentUserOnly);
            client.Connect(1500);
            using var writer = new StreamWriter(client);
            writer.Write(string.Join('\n', args));
            writer.Flush();
        }
        catch
        {
            // Primary instance may be closing
        }
    }

    public void Dispose()
    {
        _cts?.Cancel();
        _cts?.Dispose();
        if (_isPrimary && Environment.CurrentManagedThreadId == _ownerThreadId)
        {
            try { _mutex.ReleaseMutex(); } catch { }
        }
        _mutex.Dispose();
    }
}
