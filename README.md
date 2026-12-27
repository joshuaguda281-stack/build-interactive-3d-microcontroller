# NOVA-32 3D Microcontroller Lab

An interactive, browser-based 3D microcontroller board for exploring common Arduino-style hardware and firmware concepts. Rotate the board, select components, run example sketches, adjust inputs, and inspect pin activity in real time.

## Features

- Interactive 3D NOVA-32 development board built with React Three Fiber
- Orbit, zoom, isometric, top, and front camera views
- Exploded view and hover/click component descriptions
- Digital pin grid with manual GPIO control
- Potentiometer and push-button inputs
- PWM and buzzer simulation
- OLED-style status display and serial monitor
- Adjustable firmware clock speed
- Built-in example sketches:
  - Blink
  - LED Chaser
  - RGB Breathe
  - Traffic Light
  - Button Counter
  - Analog Meter
  - Theremin
  - Manual GPIO

## Controls

| Action | Control |
| --- | --- |
| Orbit the camera | Click and drag |
| Zoom | Mouse wheel or trackpad scroll |
| Select a board component or pin | Click |
| Press D12 | Hold the on-screen button or press and hold Space |
| Adjust A0 | Use the potentiometer slider or drag the 3D knob |
| Toggle a digital pin | Click a pin in the 3D view or Digital Pins panel |
| Change firmware speed | Use the Clock speed slider |
| Pause or reset firmware | Use the Run/Pause and Reset buttons |
| Enable buzzer audio | Select Theremin, hold D12, and turn on Sound |

## Getting started

### Requirements

- Node.js 20 or newer
- npm

### Install and run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

### Production build

```bash
npm run build
npm run preview
```

The production build is generated in `dist/`.

## Project structure

```text
src/
  App.tsx       Application UI, controls, and simulation loop
  Board.tsx     3D board geometry and component models
  sim.ts        Example firmware runners and pin-state logic
  main.tsx      React entry point
  index.css     Global and Tailwind styles
```

## Technology

- React 19
- TypeScript
- Vite
- Three.js
- React Three Fiber
- Drei
- Tailwind CSS
