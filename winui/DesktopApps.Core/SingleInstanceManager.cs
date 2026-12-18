using System;
using System.IO;
using System.IO.Pipes;
using System.Threading;
using System.Threading.Tasks;

namespace DesktopApps.Core;

public sealed class SingleInstanceManager : IDisposable
{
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
                    var payload = await reader.ReadToEndAsync(token);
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
