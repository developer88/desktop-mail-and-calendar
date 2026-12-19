namespace DesktopApps.Core;

public static class LegalTerms
{
    public const string Title = "Legal Notice, Non-Affiliation Disclaimer & MIT License";

    // Must match shared/installer/disclaimer.txt (verified by tests/legal-guardrails.test.js).
    public const string LicenseAndDisclaimerText =
        """
        Legal Notice, Non-Affiliation Disclaimer & License Terms

        1. INDEPENDENT THIRD-PARTY WRAPPER
        This software is an independent, open-source desktop application created solely to provide a focused, native-feeling desktop window experience for Google Workspace services on Windows 11.

        2. NO AFFILIATION WITH GOOGLE
        This software has NO affiliation, connection, sponsorship, or endorsement with Google LLC, Alphabet Inc., or any of their affiliates.
        "Google", "Gmail", "Google Calendar", and all related trademarks, logos, and web interfaces are the exclusive intellectual property of Google LLC.

        3. PRIVACY & ZERO DATA ACCESS
        - The application contains strictly ZERO telemetry, analytics, or background tracking.
        - The software does NOT read, inspect, intercept, alter, or transmit your emails, calendar events, contacts, or passwords to any developer or third-party server.
        - All session credentials and data reside exclusively between your local Microsoft Edge WebView2 runtime and Google's official servers.

        4. MIT LICENSE & LIMITATION OF LIABILITY
        Copyright (C) 2026 Andrey Eremin.

        Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

        The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

        THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
        """;
}
