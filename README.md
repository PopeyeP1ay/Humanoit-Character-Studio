

https://github.com/user-attachments/assets/68c99660-823b-4d2d-bd60-946b214cc267

# Humanoit Character Studio

**Character Creator 2.9 · Experimental preview**

An independent extension of [Humanoit](https://github.com/azakhary/humanoit), combining browser-based 3D character authoring with interactive character simulation, configurable secondary body motion, virtual environments, and local webcam facial capture.

[![Code license: MIT](https://img.shields.io/badge/code-MIT-green)](LICENSE) ![Development target](https://img.shields.io/badge/development-2.9_preview-blue) ![Platform](https://img.shields.io/badge/platform-desktop_browser-lightgrey)

**Based on Humanoit by Avetis Zakharyan.** Independent edition maintained by [PopeyeP1ay](https://github.com/PopeyeP1ay). This is an independent project and is not affiliated with Reallusion.

> **Development status:** This page describes the locally developed 2.2–2.9 update series. The custom source changes are now published on the main branch. The updates are experimental; complete installation, browser, GPU and asset compatibility testing is still required. No performance or production-readiness guarantees are made.

[What's new](#whats-new-in-character-creator-29) · [Comparison](#upstream-and-this-fork) · [Installation](#run-locally) · [Controls](#play-mode-controls) · [Changelog](#development-history) · [Limitations](#known-limitations) · [Credits](#license-and-credits)

## Live motion capture demo

The following screen recording demonstrates the Animation workspace in Live Motion mode, with a character responding to facial tracking and adjustable capture controls.

![Live motion capture demonstration](docs/media/live-motion-demo.gif)

Open **Animation → Live Motion**, select your camera, grant camera permission, and calibrate a neutral pose. Adjust expression strength, smoothing and head tracking controls as needed. Live head and body tracking are experimental; the recording demonstrates the facial preview, not full-body tracking or export.

## Overview

Humanoit supplies the core body and face editing, strand hair grooming, garment pattern authoring, animation, character fitting and export systems. Character Studio extends that foundation so creators can preview their characters in motion and interact with a configurable virtual studio, without leaving the editor.

### Inherited foundation

- Body proportions, facial sculpting, materials, eyes and makeup.
- Strand-based hair grooming and compatible hair simulation.
- Garment design, fitting and cloth simulation.
- Pose and animation tools, character project saving and supported model exports.
- Companion services, local packages and MCP-assisted workflows.

See the [upstream project](https://github.com/azakhary/humanoit) and the [editor guide](docs/editor.md) for the original capabilities.

## What's new in Character Creator 2.9

### Advanced body and jiggle physics

- Expanded regional breast and glute soft-body controls, using the inherited physics solver.
- Adjustable firmness, damping, support, shape and left/right settings.
- Motion preview and live secondary motion in Play mode, including procedural walking, running and jumping.
- Compatible live hair simulation and optional fast tailored garment preview.
- Toggle the procedural studio fitting layer for surface inspection. This is a viewport feature, not a new mesh, texture, or export system.

Physics editing requires a compatible editable, unlocked body. Fixed bodies and some grooms cannot use every control. Fast previews can introduce clothing intersections.

### Interactive Play and camera system

- Keyboard-controlled sandbox with walking, running and jumping.
- First-person, third-person follow, orbit and turnaround views.
- Procedural idle, sway and approximate movement animation.
- Basic static obstacle collisions and bounded environments.
- Temporary Play settings; stopping restores the authored pose and camera state.

### Environment and asset studio

- Configurable 10, 20, 50 and 100 metre arenas.
- Built-in procedural table, chair, floor grid and live mirror.
- Import self-contained local GLB 2.0 props and adjust position, height, rotation and scale.
- Optional per-prop static collisions.
- Adjustable mirror resolution and refresh rate; reflections use a separate render pass.

Current import limits: 64 MiB and 500,000 triangles per prop, up to 12 props. Props are session-only and are not saved into character projects.

### Dynamic lighting

- Studio, Neon Purple, RGB Party, Warm Spotlight and Blackout presets.
- Dark room mode and independent world lighting control.
- Adjustable mirror spotlight color, intensity, cone, range, softness, position and target.
- Colored local halo and animated RGB lighting.

These lighting effects are experimental, with no added dynamic shadows or full-screen bloom. Stopping Play restores original lighting and background state.

### Advanced character and clothing tools

- Body archetypes built on existing proportion controls.
- Age appearance presets and muscle definition controls (optional Athletic package required for muscle definition).
- Local custom numeric recipes.
- Convenient links to existing face, sculpt, makeup, texture, eye and hair tools.
- Procedural garment pattern generator with editable output (not a generative AI clothing model).
- Custom OBJ/GLB body fitting through the existing fitting engine.
- An original low-detail male reference mannequin was developed for the 2.8 update package. It has no production skeleton, UVs, skin weights or textures; it is not a native male Creator rig. Availability in a public release depends on inclusion of the reviewed asset.

### Live facial motion capture

- Local webcam tracking through the existing MediaPipe Tasks Vision dependency and compatible face package.
- Approximate smile, blink and jaw expression mapping onto native character controls.
- Neutral face calibration, expression strength, smoothing, left/right swap and adjustable tracking rate.
- Face-only mode or tracking within the keyboard sandbox.
- Support for a phone presented to Windows/browser as a webcam.
- Camera capture stops when Play is paused or stopped, or the editor is switched away/hidden as described by the update.

A compatible installed facial rig and browser camera permission are required. Experimental head and body tracking modules are also present in the independent beta; their compatibility and accuracy require further testing. No audio capture, video upload, native phone pairing or motion export is claimed. Tracking uses local CPU inference and may reduce FPS.

### Performance and Windows workflow

- Temporary Balanced (75% screen percentage) and Performance (50%) Play profiles, plus authored graphics mode.
- Configurable solve rate and per-stage CPU timing diagnostics.
- Optional fast tailored clothing preview and adjustable mirror workload.
- Local Windows launcher and versioned SHA-256-checked update/rollback workflow were developed for the original local installation. These scripts are separate from the editor code and should be reviewed before distribution; the standard upstream launch method remains the baseline.

## Upstream and this fork

| Area | Humanoit foundation | Character Studio 2.9 additions |
| --- | --- | --- |
| Character editing | Body, face, grooming, materials | Advanced workspace, archetypes and recipes |
| Regional soft-body physics | Existing solvers | Expanded jiggle controls and live Play integration |
| Clothing | Garment authoring and simulation | Procedural pattern generator and fast tailored preview |
| Animation | Existing pose, motion and export tools | Interactive procedural movement and camera modes |
| Virtual studio | Existing editor viewport | Keyboard sandbox, props, mirror and basic collisions |
| Lighting | Existing viewport lighting | Play lighting presets, RGB and mirror lighting |
| Facial animation | Existing face controls and animation | Experimental live webcam expression mapping |
| Performance | Existing editor controls | Temporary Play profiles and CPU diagnostics |

This table describes the focus of the modifications, not an exhaustive claim about every upstream revision. No comparative FPS, graphics-quality or stability benchmark has been established.

## Run locally

### Requirements

- Git and Node.js 22.12 or newer, with npm.
- Desktop Chrome or Edge and a compatible graphics device.
- Humanoit Companion and the required character packages, obtained through the original authorized installation workflow.
- Optional webcam (or a phone recognized as a webcam) and compatible facial rig for live capture.

### Installation

Clone the repository, then install the locked npm dependencies:

```powershell
git clone https://github.com/PopeyeP1ay/Humanoit-Character-Studio.git
cd Humanoit-Character-Studio
npm.cmd ci
npm.cmd run dev
```

Use the editor URL printed by Vite. The upstream default is `http://localhost:5848/editor`. The original customized Windows launcher used port `5850`; that launcher and its local paths are not assumed to exist in a fresh clone.

Follow the [first-launch guide](docs/editor.md#first-launch) to start Companion, approve the editor connection and install the required packages. Review their terms before downloading. Optional models and native runtimes are not installed simply by running `npm ci`.

The main branch contains the independent beta source. Windows launcher scripts are included, but clean-system installation still requires validation.

Do not commit `node_modules`, private character assets, saved projects, credentials, runtime caches or local backup folders. See [package requirements](docs/packages.md) and the [Companion guide](docs/companion.md).

## Play mode controls

After the fork's Play changes are installed, open **Play** from the toolbar or **Animation → Play**, select **Keyboard sandbox**, then start playback with a compatible editable character.

| Control | Action |
| --- | --- |
| W / A / S / D | Move |
| Shift | Run |
| Space | Jump |
| V | Switch first-person / third-person view |
| Drag viewport | Adjust camera heading and pitch |
| Esc / Stop | Exit Play and restore the authored pose |

For environments, open **Environment & assets**. For lighting, use **Play lighting**. For facial capture, choose **Live face capture**, start the camera, grant permission and calibrate a neutral expression. Select a compatible face package through Companion if required.

For a lighter preview, try Performance mode, fast tailored garments, a 256 px mirror at 10 Hz (or disable reflections), and facial tracking at 5–10 Hz. These are optional workload reductions, not guaranteed frame-rate targets.

## Development history

| Version | Documented additions |
| --- | --- |
| 2.2 | Expanded regional physics controls and fitting-layer visibility |
| 2.3 | Live Play preview, hair and body motion, camera modes |
| 2.4 | Keyboard sandbox, running/jumping, performance profiles and diagnostics |
| 2.5 | Movement fixes, fast tailored clothing preview and procedural garment patterns |
| 2.6 | Larger arenas, GLB props, mirror reflections and static collisions |
| 2.7 | Dynamic Play lighting, neon/RGB effects and dark rooms |
| 2.8 | Advanced character workspace, numeric recipes and male reference fitting |
| 2.9 | Experimental local webcam facial expression capture |

## Known limitations

- No native production-ready male character rig is supplied by these changes.
- Procedural locomotion is approximate; no full foot locking, motion-captured locomotion or exact mesh collisions.
- No furniture sitting interaction, dynamic rigid-body furniture or persistent custom environment saving.
- Experimental head and body capture require further validation; hand tracking and recording/export of live camera tracking are not established.
- Existing upstream animation/export functionality remains separate from live Play capture.
- Not all character packages, clothing types or hairstyles support every new control.
- No added GPU skinning or mesh LOD implementation; mirror and tracking may be expensive.
- Full source audit, browser rendering, webcam integration, Windows installation and real-mesh behavior still require validation.

### Proposed roadmap (not yet implemented)

1. Validate and optimize the 2.9 baseline.
2. Improve body, head and hand capture with rig retargeting.
3. Save/load studio environments and improve movement and collisions.
4. Add recording and animation tooling for live capture.
5. Explore production-quality male character support using appropriately licensed assets.

## Development and testing

```powershell
npm.cmd run test:public
npm.cmd run build
npm.cmd run packages:audit -- --source-only
```

See `package.json` for available scripts and run the full test suite with the required local packages. Earlier update packages included syntax and isolated synthetic tests; these do not establish full application or device compatibility.

Useful directories: [editor](src/app/), [clothing](src/clothing/), [hair](src/hair-studio/), [Companion](companion/) and [MCP](mcp/). Consult the [contribution guide](CONTRIBUTING.md) and [security policy](SECURITY.md).

## License and credits

- Original Humanoit: [Avetis Zakharyan and contributors](AUTHORS), [upstream repository](https://github.com/azakhary/humanoit).
- Character Studio fork: [PopeyeP1ay](https://github.com/PopeyeP1ay).
- The original MIT-licensed materials retain their copyright and permission notices in [LICENSE](LICENSE). See [LICENSES.md](LICENSES.md) for separate third-party terms.
- Preserve original attribution, package terms, asset restrictions and export conditions. The code license does not grant redistribution rights for every character asset, model, texture, optional package or runtime.

This fork is not endorsed by or affiliated with the original developer or Reallusion. Please support the original project at [humanoit.dev](https://humanoit.dev/).
