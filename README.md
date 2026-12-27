# HUMANOIT Character Studio

**Independent experimental fork maintained by [PopeyeP1ay](https://github.com/PopeyeP1ay).** Built on [Humanoit](https://github.com/azakhary/humanoit) by Avetis Zakharyan and contributors. This edition is maintained separately from the upstream project. No endorsement by the original maintainers, Reallusion, Epic Games or other third parties is claimed.

> **Withdrawn beta.** Avoid the manually uploaded `humanoit-main.zip` for v1.0.0-beta. It includes local working files outside the tagged source. Do not mirror it. If you downloaded it, keep its contents private and follow [the security policy](SECURITY.md).

HUMANOIT is a browser-based 3D character editor. The upstream project provides the foundations for character shaping, hair, clothing, posing, animation and export. This fork adds a Play sandbox, preview cameras and lighting, secondary motion controls, Windows startup tooling and a Live Motion workspace.

## Meet Amos Thorne

[![Amos Thorne smoking, looking around, dancing, boxing and exercising in Humanoit](docs/amos-thorne.webp)](docs/amos-thorne.mp4)

A ready-to-play main character with his own clothes, beard, cigarette, smoke and motions. The 10-second clip is silent. [Open it as a video (MP4, 1080p, 2.6 MB)](docs/amos-thorne.mp4). It was recorded frame by frame from the editor, so it plays more smoothly than the live view on most computers.

The **3.0** interface label describes the fork’s experimental feature series. The Git tag identifies a release and the version in package.json identifies the underlying editor package. Use the exact Git commit when reporting a problem.

## What is new in 3.0

| Area | What you can do | Where |
| --- | --- | --- |
| **Main character** | Load Amos Thorne dressed and already moving with one click. An **Age** section shapes older faces | Character → Presets, or Scene → Objects → Add |
| **Smoking** | Give any Humanoit character a cigarette with ember, ash and smoke, and play the smoking motion | Scene → Physics → Smoking |
| **Scene** | Keep several characters and GLB props together. Select, move, turn, scale, hide, lock and undo | Scene |
| **Timeline** | Give every character its own motions in a row with smooth changes | Scene → Timeline |
| **Physics** | Characters collide, push and give way. Skin and clothing dent. Adjust weight, joints, softness and grip, or leave it on automatic | Scene → Physics |
| **Pull joints** | Drag hands, arms, head or hips with the mouse. Pull the hips onto a sofa and the character sits | Scene, key T |
| **Mouth** | Push a small object to the lips and the mouth opens around it | Scene → Physics → Put in mouth |
| **MoCap** | Turn a video into a performance with body, hands and face, correct it and play it on any character | Animation → MoCap |
| **Live Motion** | Drive the character with a webcam, also over a playing motion | Animation → Live Motion |
| **Clothing** | Draft tops, dresses, skirts, trousers and shorts to the body and sew them on | Clothing → Library → Made to measure |
| **Hair** | Turn a 3D hair, beard or mustache mesh into editable strands | Hair |
| **Face** | 24 face presets, 51 more expressions and full tongue controls | Face |
| **Motions** | 45 looping motions and 28 tests for the face and body | Animation → Library |

The [changelog](CHANGELOG.md) lists every change and the [editor guide](docs/editor.md) explains each tool. Everything here is experimental. Read the [test record and known limits](TESTING.md) before relying on a workflow.

## What you need

| | Requirement |
| --- | --- |
| Computer | Windows 10 or later (x64), macOS 14 or later, or Linux with glibc 2.27 or later |
| Browser | A current Chrome or Edge with hardware acceleration. The optional RGB MoCap tracker needs WebGPU |
| Node.js | [Node.js 24 LTS with npm](https://nodejs.org/). Version 22.12 is the minimum |
| Internet | For the first installation and for downloads you choose. The editor then runs on your computer |
| Optional | A webcam for Live Motion |

You do not need Python, Blender or a compiler for the normal setup. Companion prepares its own private tools if they are missing.

## Install

**Windows**

1. Choose **Code → Download ZIP** on this page and extract it to a new writable folder. Do not overwrite a working installation.
2. Run **Install-and-Start.bat**. It installs the dependencies and opens the editor.
3. Next time run **humanoit.bat**. Press Ctrl+C in its window to stop.

**macOS, Linux or Git**

```sh
git clone https://github.com/PopeyeP1ay/Humanoit-Character-Studio.git
cd Humanoit-Character-Studio
npm ci
npm run dev
```

Open [the local editor](http://localhost:5848/editor) if it does not open by itself. Verify the local address before approving Companion.

**First launch:** the character models are not in this repository. On the first screen choose **Set up packages**, review the terms and choose **Download**. Later you find the same page under **Settings → Integrations → Packages**. See [first launch](docs/editor.md#first-launch).

**Update:** download the new ZIP to a new folder, or run `git pull` and then `npm ci`. Save your projects first. To keep data in a custom location set `HUMANOIT_HOME` or put an absolute path in `humanoit-home.local`. Keep that file private.

The older [2.9 preview for Windows](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/tag/v2.9.0-preview.2) stays available. It does not include the 3.0 features.

## What is included

| Folder | Contents |
| --- | --- |
| `src` | The editor: characters, scene, physics, clothing, hair, motion and capture |
| `companion`, `services` | The local helper that downloads, checks and converts packages |
| `public` | Icons, previews, license texts and generated assets |
| `docs` | Guides for the editor, hair, packages, Companion and MCP |
| `scripts`, `tests` | Tools, checks and tests |
| `mcp`, `integrations`, `skills` | Optional assistant and tool integrations |

Included in the code: Amos and the other character designs, garment patterns, motion loops, face presets and expressions. Not included: the character models they are applied to, tracking models, `node_modules`, and anyone's projects or recordings.

## What is downloaded and why it is not in Git

| What | Size | How you get it |
| --- | --- | --- |
| JavaScript dependencies (Three.js, Vite, MediaPipe, ONNX Runtime and others) | Listed in [package-lock.json](package-lock.json) | `npm ci` or Install-and-Start.bat |
| Character body, head, rig and textures, photo landmarks and anatomy | Up to about 186 MB | **Set up packages** on the first screen |
| RGB MoCap tracker, standard | 142 MB | Optional, in Packages |
| RGB MoCap tracker, high accuracy | 129 MB | Optional, in Packages. **Noncommercial use only** |
| Portrait hair generator | See its terms | Optional, in Packages. **Internal noncommercial research only** |

Models and textures belong to their publishers. Many may not be redistributed, so each user downloads them after reviewing the terms. Please do not add them, your projects or `node_modules` to a pull request. The [package guide](docs/packages.md) lists every source.

## Live Motion demo

[![HUMANOIT tracking a smile, blinks and head turns in Live Motion](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/download/v2.9.0-preview.2/Humanoit-Live-Motion-Preview.webp)](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/download/v2.9.0-preview.2/Humanoit-Live-Motion-Demo.mp4)

[Download the 19-second demo (MP4, 8.4 MB)](https://github.com/PopeyeP1ay/Humanoit-Character-Studio/releases/download/v2.9.0-preview.2/Humanoit-Live-Motion-Demo.mp4), recorded with version 2.9.

## Explore the editor

- **Play** lets you test movement, physics, cameras and local scene props. Use W A S D to walk, Shift to run, Space to jump and V to change cameras. Stop restores the authored pose and camera.
- **Live Motion** uses a compatible Creator character and a webcam. Choose Start camera, grant permission and calibrate a neutral face. Automatic tongue recognition is not advertised.
- Tracking runs locally in the browser. The camera request does not include audio. Stop the camera or leave Live Motion to release it.
- Third-party integrations and optional network services have their own data flows. Review permissions and [Companion setup](docs/companion.md) before connecting them.

## Develop

```sh
npm run test:public              # tests that need no private character files
npm run build:web                # web build
npm run licenses:check
npm run packages:audit -- --source-only
```

Start with [DEVELOPMENT.md](DEVELOPMENT.md) and [CONTRIBUTING.md](CONTRIBUTING.md). `npm test` also runs tests that need the installed character files.

## Licensing and contributions

The [MIT license](LICENSE) applies to the covered code and documentation. The [license inventory](LICENSES.md) records specific exceptions. Do not assume the software license grants rights to artwork, models, logos, textures, datasets, recordings, user projects or exports. Each input retains its own terms. A screenshot or video may require separate permissions.

[Attribution](ATTRIBUTION.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Notice](NOTICE) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)
