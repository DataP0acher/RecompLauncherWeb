# RecompLauncherWeb on oaknectar-rds

This Windows release candidate uses the existing Steam user's interactive desktop. It adds an authenticated web manager and keeps the desktop launcher available for onboarding and game-specific setup. The browser never asks for a second password or token. A proxy must authenticate and authorize each request before forwarding it. The server trusts exactly one network peer and one forwarded username. No outbound auth callback or public listener is needed.

## Before installation

* Reserve stable private IPv4 addresses for the host and the immediate proxy or connector. They must be different machines. Use the actual source address seen by Windows. Do not trust a shared gateway, client subnet, or shared NAT address. Clients on the trusted peer can impersonate the admin. Dedicate that peer to trusted services.
* Use a protected network or encrypted tunnel between the final proxy and host. The backend speaks HTTP. Restrict inbound TCP 47831 on Windows and the network to the single proxy IP. Remove conflicting broad allow rules. Decline broad firewall prompts. Do not expose this port to the internet.
* Use the Windows account that already runs Steam. Install WebView2 Runtime if missing. Back up the existing launcher settings, game saves and Steam userdata with Steam closed. The desktop data can be shared with upstream. Do not run both launchers.
* Download the Windows artifact from the successful [companion workflow](https://github.com/DataP0acher/RecompLauncherWeb/actions/workflows/companion-windows.yml) for the intended commit. Check the EXE with Get-FileHash against the workflow log. The package is unsigned. Extract all files. Review Install.ps1 before running it.

## Pangolin

1. Create an HTTPS resource on a dedicated hostname at the root path. Require user login, restrict access to your administrator account and enable forwarded identity headers on all routes. Disable public bypasses, anonymous paths and shared links. See [Pangolin header settings](https://docs.pangolin.net/self-host/advanced/config-file).
2. Strip any client-supplied Remote-User before inserting the signed-in username. Forward exactly one Remote-User on every authenticated request, including static assets. Preserve Origin and X-Recomp-Request. An email address works only if it is the actual username. A different forward-auth provider can map its verified username to Remote-User.
3. Point the target at http://HOST_PRIVATE_IP:47831. Disable caching. Permit streaming POST bodies up to the desired image size and allow sufficient request time. The manager accepts at most 64 GiB per input, stops after 90 seconds without another chunk and checks available space every 64 MiB to leave around 10 GiB available. Allow additional space for extraction.
4. In an elevated PowerShell on the host, after substituting the real addresses and confirming your active profile, a scoped firewall rule can be created with

~~~powershell
New-NetFirewallRule -DisplayName 'RecompLauncherWeb from Pangolin' -Direction Inbound -Protocol TCP -LocalAddress 10.0.0.20 -LocalPort 47831 -RemoteAddress 10.0.0.30 -Profile Domain,Private -Action Allow
~~~

## Install and start

Use ordinary Windows PowerShell in the extracted directory as the Steam user. Replace the example addresses, origin and case-sensitive administrator username. Omit the trailing slash. Use -ValidateOnly to check parameter formatting without installation.

~~~powershell
.\Install.ps1 -Listen 10.0.0.20 -Proxy 10.0.0.30 -Origin https://games.example.org -Admin alice
Get-Content "$env:LOCALAPPDATA\RecompLauncherWeb\companion-status.txt"
~~~

The script installs under %LOCALAPPDATA%\RecompLauncherWeb and creates a per-user Startup shortcut unless you pass -NoStartup. Disable duplicate launcher startup entries. Start Steam in the same session. After reboot the user must sign in. Disconnecting an RDS session and signing out are different. Signing out terminates the app. Check session policies and test display availability for Remote Play after disconnect.

Complete desktop onboarding. In Settings select a dedicated library on the 1 TB game drive, for example G:\RecompLibrary if G is the correct volume. Keep library access restricted to trusted users. Open the configured HTTPS origin. Refresh the catalog and choose the console before installation. Existing installs retain their original directories. New installs use Consoles/<console>/Games and source files use Consoles/<console>/Inputs/game-<id>. Inputs are retained on uninstall. Reclaim superseded uploads manually after checking the game profile. Set the input role to game, update or an exact profile input ID. File names are randomized. For sets that depend on original names, use desktop setup. Run each game locally before exporting a shortcut.

## Release checks

* Confirm that anonymous browser access requires sign-in, an unauthorized user is denied even with a forged Remote-User, and a direct request from a different machine cannot load the UI. From the proxy machine a direct request without identity must return 403. Never disable these checks to fix a 403. Verify the TCP peer, forwarded username and exact origin.
* Use an expendable game to check install, supported ISO upload, setup and launch. Interrupt a transfer and check disk usage. Check that game data is on the intended drive.
* Exit Steam normally on the host. Use Add to Steam, then start Steam and check the non-Steam shortcut in Big Picture. Repeat to check for duplicates. The web UI uses upstream shortcut handling and leaves a running Steam instance alone. Verify artwork, controller, sound, streaming and return to Big Picture with a paired Steam Link client.
* Reboot and sign in to confirm startup. Test uninstall only with disposable files and a backup. Verify saves separately. Promote only after these checks pass.

## Maintenance

Close the launcher including the tray icon before rerunning the installer. It saves an adjacent timestamped backup of the installation folder. Back up the library and Steam data separately. Upstream desktop binary updates are disabled. For rollback, close the app, move the failed install aside, restore the previous folder at its original path and recheck the proxy policy. An old token-only preview cannot safely be exposed at the proxy. To remove the companion, close it, delete its Startup shortcut and installation folder, remove the proxy resource and the scoped firewall rule, and retain the game library as needed.
