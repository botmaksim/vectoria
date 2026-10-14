# Vectoria: Mathematical Graphing Calculator & Simulation Engine

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://typescriptlang.org/)
[![Svelte](https://img.shields.io/badge/Svelte-5-orange.svg)](https://svelte.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.x-purple.svg)](https://vitejs.dev/)
[![Canvas](https://img.shields.io/badge/Canvas-HTML5%20Graphics-red.svg)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Vectoria is a high-performance vector graphics and mathematical plotting environment built with Svelte and TypeScript. The application provides real-time rendering of parametric equations, vector fields, and physical simulations through hardware-accelerated HTML5 Canvas pipelines.

---

## Table of Contents
1. [Core Features](#core-features)
2. [Engine Architecture](#engine-architecture)
3. [Prerequisites](#prerequisites)
4. [Build & Execution](#build--execution)
5. [Directory Structure](#directory-structure)
6. [License](#license)

---

## Core Features

* **Mathematical Function Plotting**: Real-time evaluation of Cartesian, polar, and parametric mathematical curves.
* **Vector Field Simulation**: Visualizes gradient, divergence, and curl vector distributions with interactive particle tracers.
* **High-Precision Canvas Pipeline**: Dynamic scale adjustment, viewport pan and zoom transformations, and coordinate grid snapping.
* **Reactive Controls**: Instant simulation parameter tuning via Svelte reactive stores.

---

## Engine Architecture

* **Plotting Engine**: Evaluates numerical expressions across discrete intervals and dispatches coordinate batches to the 2D canvas context.
* **UI Shell**: Svelte interface managing equation inputs, color palettes, domain boundaries, and rendering presets.
* **Build System**: Vite bundler generating optimized static assets.

---

## Prerequisites

* Node.js 20 or higher
* npm or pnpm package manager

---

## Build & Execution

```bash
git clone git@github.com:botmaksim/vectoria.git
cd vectoria

npm install
npm run dev
```

Assemble optimized production bundle:
```bash
npm run build
```

---

## Directory Structure

```text
vectoria/
├── index.html               # Web application entry document
├── package.json             # Project dependencies and build scripts
├── vite.config.ts           # Bundler configuration
├── tsconfig.json            # TypeScript compiler configuration
├── Dockerfile               # Containerized deployment definition
└── src/                     # Source modules
    ├── components/          # Svelte canvas and parameter controls
    ├── math/                # Expression evaluation and calculus utilities
    └── main.ts              # Application initialization
```

---

## License

This project is open-source software licensed under the [MIT License](LICENSE).
