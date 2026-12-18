# Tribal Anthem: Flute Motion Interaction (prototype)

An Android phone's gyroscope drives a Three.js particle visualisation. No microphone or airflow sensing is used.

The phone and laptop pair directly (WebRTC) using a 4-character code. No relay server, accounts or configuration are needed.

```
tribal-anthem-flute/
├── docs/                      Website (publish with GitHub Pages)
│   ├── index.html             Start page
│   ├── controller.html        Phone screen
│   ├── visualizer.html        Laptop / LED screen
│   ├── css/base.css
│   └── js/                    config.js (tweak here), mapping.js, peer-link.js, shared.js, controller.js, visualizer.js
└── extras/relay-server/       Optional Node.js WebSocket relay (not used by default)
```

## Publish on GitHub Pages (once, about 5 minutes)

Phones only allow motion sensors on https pages, so the site must be online.

1. Create a GitHub repository (for example `tribal-anthem`). Upload the contents of this folder, so that the `docs` folder is at the top of the repository.
2. Repository **Settings → Pages**. Source: *Deploy from a branch*. Branch: `main`. Folder: `/docs`. Save.
3. After a minute your site is live at `https://YOUR-NAME.github.io/tribal-anthem/`.

## Use it

1. **Laptop:** open your site, choose **Open the visualisation**. A 4-character code appears at top right. Press **Full screen**.
2. **Phone (Chrome):** open the same site, choose **Open the controller**, type the code (or use **Copy phone link** on the laptop to send the link with the code filled in).
3. Tap **Start Motion Sensor**, allow motion access if asked, and rotate the phone.

No phone handy? On the visualiser hold **Space** to simulate a flute; the arrow keys change direction.

## Multiple flutes

Each phone gets its own device ID automatically (editable under *Device settings*). All phones enter the same code.

- **Individual mode:** each flute drives its own layer and colour (up to 4 layers).
- **Collective mode:** flutes combine as `0.7 × average + 0.3 × strongest`, so adding phones never exceeds the maximum.

## Tuning

Everything is in `docs/js/config.js`: speed thresholds, damping, wave size and frequency, glow, camera drift, colours, update rate (`SEND_HZ`).

On the phone, *Device settings* lets you choose the rotation axis and swap clockwise and anticlockwise to match how the phone is mounted.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Phone says motion sensors need https | Open the GitHub Pages address, not a local `http://` address. |
| "No rotation data arrived" | Chrome → Site settings → Motion sensors → Allow. Turn off battery saver. |
| "No screen with this code" | Check the code. The laptop page must stay open. Reloading it creates a new code. |
| Will not connect on mobile data | Put both devices on the same Wi-Fi. Some mobile networks block direct links. |
| "Pairing service unreachable" | Both devices need internet. The free PeerJS service occasionally has outages; try again shortly. |

## Notes

- Pairing uses the free public PeerJS service (`peerjs.com`). It only introduces the devices; motion data goes device to device. For a permanent installation, a self-hosted PeerJS server or the relay in `extras/relay-server` removes that dependency.
- Three.js and PeerJS load from the jsDelivr CDN, so internet access is needed.
- Visuals are abstract rings, waves and particles; no cultural symbols are used.
- Not yet tested on real devices. Please report what you see.
