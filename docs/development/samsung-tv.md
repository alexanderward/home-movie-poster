# Samsung TV app installation

Frame provides a full-screen Tizen launcher for the existing `/display` page. It runs on the TV and
loads the live display over the home network. The target is Samsung TV models with Tizen 9.0 or later,
including the 2025 Samsung The Frame LS03F lineup. If the Frame server is unavailable at launch, the
app shows **Server offline** and retries after three seconds until it can open the display.

## Prepare the app

From the repository root, pass the Frame server's LAN origin to the preparation script. Use the
address that opens the built Frame display from another device on the network. Include the port if
it differs from the HTTP or HTTPS default.

```powershell
uv run python scripts/prepare_tizen.py http://192.168.1.10
```

The script writes the TV app files to `.data/tizen/Frame`. Run it again and rebuild the signed
package if the server address changes. The launcher supports the TV's portrait and landscape modes.
Use 0° in `/admin` when the TV already presents the app in portrait. Use 90° or 270° when Frame
needs to rotate the display for a vertical mount.

## Sign and install

1. Set up the [Tizen SDK](https://samsungtizenos.com/tools-download/) in VS Code or through the CLI installer. Add the Samsung TV Extension, Samsung Certificate Extension, and Web CLI. Samsung lists TV Extension 9.0 or later for the LS03F. [Samsung SDK package setup](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)
2. On the TV, go to **Apps → App Settings**, enter **12345** on the remote, turn on Developer Mode, and enter the development PC's LAN IP. Turn the TV fully off and back on. Connect to the TV using its LAN IP in the SDK Device Manager. [Samsung TV device setup](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html)
3. Sign in through Samsung Certificate Manager and make a **Samsung TV** certificate profile with the TV's device ID (DUID) in the distributor certificate. In the SDK Device Manager, use **Permit to install applications** for the connected TV. Keep certificates outside the repository. [Samsung certificate setup](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html)
4. From the repository root, package the prepared files with the profile and install the resulting `.wgt` on the TV. Use the target name from `sdb devices` and the `.wgt` filename printed by the packaging command. [Samsung TV CLI reference](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html)

   ```powershell
   tizen package -t wgt -s FrameTV -- .data/tizen/Frame
   sdb devices
   tizen install -t TV_TARGET --name Frame.wgt -- .data/tizen/Frame
   ```

5. Open **Frame** from the TV's Apps menu. Check that the poster fills the screen in its mounted orientation and that an override from `/admin` appears on the TV.
