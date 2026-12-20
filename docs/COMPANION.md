# RecompLauncherWeb • Steam companion

This development branch adds an optional, local web manager to the Rust desktop launcher. Run it in the Steam user session. The first build resolves new Cargo dependencies.

## Windows development

Follow [the desktop build guide](BUILDING.md). Run `node tests/companion.mjs` from the repository root for mocked interface checks.

From the repository root in PowerShell run

    npm ci
    cargo test --manifest-path src-tauri/Cargo.toml --lib companion::tests
    $env:RECOMP_ADMIN_TOKEN = [guid]::NewGuid().ToString("N")
    Write-Host $env:RECOMP_ADMIN_TOKEN
    npm run dev

Exit any other RecompLauncher instance first. Use a test library and back up Steam userdata. Finish desktop onboarding and select a dedicated local library. Open http://127.0.0.1:47831 and paste the printed key. Keep the host running. No token means no server. For another machine use SSH local forwarding of port 47831 to the same loopback address and port. Never publicly expose this API. Only use trusted catalog entries and inputs. Keep the token, library and Steam data outside Git.

## Acceptance checklist

1. Refresh catalog. Pick Catalog, select the console before installing. Check Consoles/<console>/Games under the configured library. Some catalog entries lack console metadata. Existing installs stay in place.
2. Under Installed, expand Game files. Upload one file at a time, up to 64 GiB, using game, update or a specific profile input ID. Files get unique names under Consoles/<console>/Inputs/game-<id>. Confirm disk space beforehand. Use desktop setup for multi-file sets that depend on exact filenames. Run setup and check desktop progress. A disc image needs a compatible game profile and version. Test the game locally first.
3. Exit Steam normally. Select games and add to Steam. This uses upstream account selection, artwork and launch handling. Reopen Steam. Verify no duplicates after repeating, controller navigation, launch, audio and exit to Big Picture from Steam Link. Do not restart Steam mid-stream.
4. Test uninstall only on a disposable managed install. Save retention is requested from upstream. Source uploads remain on disk. Remove obsolete inputs manually after confirming they are unused.
5. Avoid upstream binary updates that replace the modified launcher.

The compact web view has no ad slots, remote scripts or tracking. Desktop features and updater are unchanged. This preview makes no binary size or performance claims.
