using System;
using System.IO;
using System.Text;

namespace DesktopApps.Core;

public static class CrashLogger
{
    private const long MaxLogBytes = 256 * 1024;
    private static readonly object LogLock = new();

    public static string GetLogPath(DesktopAppConfig config) =>
        Path.Combine(config.DataDirectory, "crash.log");

    public static void LogException(DesktopAppConfig config, string source, Exception? exception, string? message = null)
    {
        try
        {
            var path = GetLogPath(config);
            var timestamp = DateTimeOffset.UtcNow.ToString("O");
            var sb = new StringBuilder();
            sb.Append('[').Append(timestamp).Append("] ").Append(source);
            if (!string.IsNullOrWhiteSpace(message))
            {
                sb.Append(": ").Append(message);
            }
            sb.AppendLine();
            if (exception is not null)
            {
                sb.AppendLine(exception.ToString());
            }
            sb.AppendLine();

            var entry = sb.ToString();
            lock (LogLock)
            {
                Directory.CreateDirectory(config.DataDirectory);
                if (File.Exists(path) && new FileInfo(path).Length > MaxLogBytes)
                {
                    var backupPath = path + ".old";
                    File.Move(path, backupPath, overwrite: true);
                }
                File.AppendAllText(path, entry, Encoding.UTF8);
            }
        }
        catch
        {
            // Never throw while logging a crash
        }
    }
}
