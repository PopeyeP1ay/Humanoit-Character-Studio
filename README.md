# HUMANOIT Character Studio

**Independent experimental fork maintained by [PopeyeP1ay](https://github.com/PopeyeP1ay).** Built on [Humanoit](https://github.com/azakhary/humanoit) by Avetis Zakharyan and contributors. This edition is maintained separately from the upstream project. No endorsement by the original maintainers, Reallusion, Epic Games or other third parties is claimed.

> **Withdrawn beta.** Avoid the manually uploaded `humanoit-main.zip` for v1.0.0-beta. It includes local working files outside the tagged source. Do not mirror it. If you downloaded it, keep its contents private and follow [the security policy](SECURITY.md).

HUMANOIT is a browser-based 3D character editor. The upstream project provides the foundations for character shaping, hair, clothing, posing, animation and export. This fork adds a Play sandbox, preview cameras and lighting, secondary motion controls, Windows startup tooling and a Live Motion workspace.

## Live Motion demo

[![HUMANOIT tracking a smile, blinks and head turns in Live Motion](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/download/v2.9.0-preview.2/Humanoit-Live-Motion-Preview.webp)](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/download/v2.9.0-preview.2/Humanoit-Live-Motion-Demo.mp4)

[Download the full 19-second demo (MP4, 8.4 MB)](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/download/v2.9.0-preview.2/Humanoit-Live-Motion-Demo.mp4)

The **2.9** interface label describes the fork’s experimental feature series. The Git tag identifies a release and the version in package.json identifies the underlying editor package. Use the exact Git commit when reporting a problem.

## Explore the editor

- **Play** lets you test movement, physics, cameras and local scene props. In the keyboard sandbox, use W A S D to walk, Shift to run, Space to jump and V to change cameras. Stop restores the authored pose and camera.
- **Live Motion** uses a compatible Creator character and a webcam. Choose Start camera, grant permission and calibrate a neutral face. Head movement, expressions and optional body tracking are experimental. Supported rigs expose manual tongue adjustments. Individual finger tracking and automatic tongue recognition are not advertised.
- Tracking runs locally in the browser. The camera request does not include audio. Stop the camera or leave Live Motion to release it. A tracking cap of 60 Hz is an upper limit. Device, scene and camera performance determine the actual rate.
- Third-party integrations and optional network services have their own data flows. Review permissions and [Companion setup](docs/companion.md) before connecting them.

## Windows quick start

1. Install [Node.js 24 LTS with npm](https://nodejs.org/). Use Node 22.12 or later.
2. Extract the [Windows preview ZIP](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/download/v2.9.0-preview.2/Humanoit-2.9.0-preview.2-Windows.zip) to a new writable folder. Do not overwrite a working installation.
3. Run **Install-and-Start.bat**. Internet access is required to install dependencies. The editor and Companion share one console. Your browser opens when both are ready.
4. For subsequent launches run **humanoit.bat**. Press Ctrl+C to stop the services started by this launcher.

For a custom data location set HUMANOIT_HOME or place an absolute directory path in humanoit-home.local. Keep that file private. For a source checkout run npm ci and then use the launcher.

Open [the local editor](http://localhost:5848/editor). Verify the local address before approving Companion. Use **Settings → Integrations → Packages** to review available packages, terms and installation options. Obtain only materials you are authorized to use. See [first launch](docs/editor.md#first-launch) and the [package guide](docs/packages.md).

## Licensing and contributions

The [MIT license](LICENSE) applies to the covered code and documentation. The [license inventory](LICENSES.md) records specific exceptions. Do not assume the software license grants rights to artwork, models, logos, textures, datasets, recordings, user projects or exports. Each input retains its own terms. A screenshot or video may require separate permissions.

[Attribution](ATTRIBUTION.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Notice](NOTICE) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)
