<script lang="ts">
  /**
   * @file GraphCanvas.svelte
   * @brief Dual-layer WebGL and Canvas 2D interactive mathematical viewport component.
   * @details Coordinates animation frames, expression compilation, background WebGL shader compilation via WorkerPool, topological scene resolution, Verlet physics stepping, and pointer/wheel pan-zoom interactions.
   */

  import { onDestroy, onMount } from 'svelte';
  import { get } from 'svelte/store';
  import type {
    CompiledEquation,
    CompiledEquationData,
    EvaluationScope,
    PointOfInterest,
    ThemeColors,
  } from '../../core/types';
  import { compileExpression } from '../../core/math/evaluator';
  import { physicsEngine } from '../../core/math/physicsEngine';
  import { Camera } from '../../core/renderer/camera';
  import { plotExpressions } from '../../core/renderer/plotter';
  import { WebGLRenderer } from '../../core/renderer/webglRenderer';
  import { compilerPool } from '../../core/workers/workerPool';
  import { isRecording, startRecordingTrigger, stopRecordingTrigger } from '../../state/recorder';
  import { settings } from '../../state/settings';
  import {
    camera,
    expressions,
    selectedExpressionId,
    sliders,
    tickerActive,
  } from '../../state/store';
  import { theme } from '../../state/theme';
  import { timeState } from '../../state/timeState';
  import { activeTool } from '../../state/tools';
  import { Logger } from '../../utils/logger';
  import Timeline from '../Timeline.svelte';
  import { createInitialToolState, handleToolPointerDown } from './canvasEvents';
  import {
    hitTestCurve,
    hitTestPoi,
    hitTestPoint,
    hitTestTablePoint,
    snapMathPoint,
  } from './hitTesting';
  import {
    collectDefinitions,
    expandCompiledExpression,
    resolveSceneEquations,
    resolveScopePoint,
  } from './sceneEvaluator';

  /** @brief Foreground Canvas 2D element used for axes, explicit/parametric plots, CAD primitives, and overlays. */
  let canvas: HTMLCanvasElement;
  /** @brief Background WebGL canvas element used for GPU-accelerated implicit equations and inequalities. */
  let webglCanvas: HTMLCanvasElement;
  /** @brief Container wrapper used to measure viewport dimensions. */
  let container: HTMLDivElement;

  /** @brief Viewport camera instance synchronized with the global `camera` store. */
  const cam = new Camera();
  /** @brief WebGL shader compilation and fullscreen quad renderer instance. */
  const webgl = new WebGLRenderer();

  /** @brief Compilation cache keyed by expression id to skip unchanged AST recompilation across frames. */
  const compiledCache = new Map<
    string,
    {
      text: string;
      data: CompiledEquationData | null;
      customFunctionsStr: string;
      macrosStr: string;
    }
  >();

  let isDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let currentMouseX = 0;
  let currentMouseY = 0;

  let toolState = createInitialToolState();

  const activePointers = new Map<number, PointerEvent>();
  let lastPinchDistance = 0;
  let lastPinchCenter = { x: 0, y: 0 };

  let themeColors: ThemeColors = {
    major: '#d1d5db',
    minor: '#f3f4f6',
    text: '#6b7280',
    bg: '#ffffff',
  };

  $: {
    void $activeTool;
    toolState = createInitialToolState();
  }

  $: if (canvas && webglCanvas) {
    themeColors =
      $theme === 'dark'
        ? { major: '#4b5563', minor: '#1f2937', text: '#9ca3af', bg: '#111827' }
        : { major: '#d1d5db', minor: '#f3f4f6', text: '#6b7280', bg: '#ffffff' };
    canvas.style.backgroundColor = 'transparent';
    webglCanvas.style.backgroundColor = themeColors.bg;
  }

  $: {
    const requiredVars = new Set<string>();
    const { customFunctions, macros, customNames } = collectDefinitions($expressions, true);
    for (const expr of $expressions) {
      const compiled = compileExpression(expr.text, customFunctions, customNames, macros);
      if (compiled?.vars) {
        compiled.vars.forEach((v) => {
          if (!customNames.has(v) && v !== 't') {
            requiredVars.add(v);
          }
        });
      }
    }
    sliders.syncVars(Array.from(requiredVars));
  }

  let lastEquationsToDraw: CompiledEquation[] = [];
  let lastScope: EvaluationScope = {};
  let draggingPointId: string | null = null;
  let hoveredPointId: string | null = null;
  let hoveredCurveId: string | null = null;
  let currentPois: PointOfInterest[] = [];
  let activeTooltip: { screenX: number; screenY: number; text: string } | null = null;

  const unsubscribeCam = camera.subscribe((state) => {
    cam.state = state;
  });

  let mediaRecorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];
  let compositeCanvas: HTMLCanvasElement | null = null;
  let compositeCtx: CanvasRenderingContext2D | null = null;

  const unsubStartRec = startRecordingTrigger.subscribe((val) => {
    if (val) {
      startRecording();
      startRecordingTrigger.set(false);
    }
  });

  const unsubStopRec = stopRecordingTrigger.subscribe((val) => {
    if (val) {
      stopRecording();
      stopRecordingTrigger.set(false);
    }
  });

  /**
   * @brief Starts recording the composited WebGL and Canvas 2D layers into a downloadable WebM video.
   */
  function startRecording(): void {
    if (!canvas || !webglCanvas || typeof MediaRecorder === 'undefined') return;
    compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = canvas.width;
    compositeCanvas.height = canvas.height;
    compositeCtx = compositeCanvas.getContext('2d');
    if (!compositeCtx) return;

    const stream = compositeCanvas.captureStream(60);
    mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordedChunks.push(e.data);
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vectoria_export_${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      recordedChunks = [];
    };

    mediaRecorder.start();
    isRecording.set(true);
  }

  /**
   * @brief Stops an active MediaRecorder capture session and releases composite buffers.
   */
  function stopRecording(): void {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
    isRecording.set(false);
    compositeCanvas = null;
    compositeCtx = null;
  }

  onMount(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    webgl.init(webglCanvas);
    let animationFrameId = 0;
    let lastTime = 0;

    /**
     * @brief Single `requestAnimationFrame` tick compiling, resolving, stepping physics, and rendering all layers.
     * @param timestamp High-resolution animation frame timestamp in milliseconds.
     */
    function render(timestamp: number): void {
      if (lastTime === 0) lastTime = timestamp;
      const dt = (timestamp - lastTime) / 1000;
      lastTime = timestamp;

      cam.setTransform([
        [1, 0],
        [0, 1],
      ]);
      sliders.tickAnimations(dt);

      if ($timeState.isPlaying) {
        timeState.update((s) => {
          let newT = s.t + dt * s.speed;
          if (s.isLooping && newT > s.maxT) newT = 0;
          return { ...s, t: newT };
        });
      }

      const ratio = window.devicePixelRatio || 1;
      const width = container.clientWidth;
      const height = container.clientHeight;

      if (
        canvas.width !== Math.floor(width * ratio) ||
        canvas.height !== Math.floor(height * ratio)
      ) {
        canvas.width = Math.floor(width * ratio);
        canvas.height = Math.floor(height * ratio);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;

        webglCanvas.width = canvas.width;
        webglCanvas.height = canvas.height;
        webglCanvas.style.width = canvas.style.width;
        webglCanvas.style.height = canvas.style.height;
      }

      ctx!.save();
      try {
        ctx!.scale(ratio, ratio);

        const currentScope: EvaluationScope = { t: $timeState.t };
        for (const [key, slider] of Object.entries($sliders)) {
          currentScope[key] = slider.value;
        }

        const activeTables = $expressions.filter((e) => e.type === 'table');
        for (const table of activeTables) {
          if (!table.points) continue;
          const validPoints = table.points.filter((p) => p.x !== null && p.y !== null);
          if (table.xCol) currentScope[table.xCol] = validPoints.map((p) => p.x);
          if (table.yCol) currentScope[table.yCol] = validPoints.map((p) => p.y);
        }

        const equationsToDraw: CompiledEquation[] = [];
        const { customFunctions, macros, customNames } = collectDefinitions($expressions, false);
        const customFunctionsStr = JSON.stringify(customFunctions);
        const macrosStr = JSON.stringify(macros);

        for (const expr of $expressions) {
          if (!expr.visible) continue;

          if (expr.type === 'table') {
            if (expr.points && expr.points.length > 0) {
              const validPoints = expr.points.filter((p) => p.x !== null && p.y !== null);
              if (validPoints.length > 0) {
                equationsToDraw.push({
                  id: expr.id,
                  name: undefined,
                  color: expr.color,
                  type: 'point',
                  vars: [],
                  isDraggable: false,
                  pointData: () => ({
                    x: validPoints.map((p) => p.x),
                    y: validPoints.map((p) => p.y),
                  }),
                  lineWidth: expr.lineWidth,
                  lineStyle: expr.lineStyle,
                  pointStyle: expr.pointStyle,
                });
              }
            }
            continue;
          }

          let cached = compiledCache.get(expr.id);
          const needsRecompile =
            !cached ||
            cached.text !== expr.text ||
            cached.customFunctionsStr !== customFunctionsStr ||
            cached.macrosStr !== macrosStr;

          if (needsRecompile) {
            const compiled = compileExpression(expr.text, customFunctions, customNames, macros);
            cached = {
              text: expr.text,
              customFunctionsStr,
              macrosStr,
              data: compiled,
            };
            compiledCache.set(expr.id, cached);

            if (
              compiled &&
              (compiled.type === 'implicit' || compiled.type === 'inequality') &&
              !compiled.glslExpr
            ) {
              compilerPool
                .compileGLSLAsync(
                  expr.id,
                  expr.text,
                  false,
                  customFunctions,
                  Array.from(customNames),
                  macros
                )
                .then((workerResult) => {
                  if (workerResult.success && workerResult.glsl) {
                    const stillCached = compiledCache.get(expr.id);
                    if (stillCached?.data) {
                      stillCached.data.glslExpr = workerResult.glsl;
                      stillCached.data.glslUniforms = workerResult.uniforms;
                    }
                  }
                })
                .catch((err) => {
                  Logger.debug('GraphCanvas', 'Background GLSL compilation failed.', err);
                });
            }
          }

          const compiledData = cached?.data;
          if (compiledData) {
            equationsToDraw.push(...expandCompiledExpression(expr, compiledData, currentScope));
          }
        }

        resolveSceneEquations(equationsToDraw, currentScope, $tickerActive, {
          updateSubstitutedResult: expressions.updateSubstitutedResult,
          updateRegressionParams: expressions.updateRegressionParams,
          updateSliderValue: sliders.updateValue,
          setTransform: (m) => cam.setTransform(m),
        });

        lastEquationsToDraw = equationsToDraw;
        lastScope = currentScope;

        const webglEquations: CompiledEquation[] = [];
        const cpuEquations: CompiledEquation[] = [];

        for (const eq of equationsToDraw) {
          const baseId = eq.id.split('_')[0];
          eq.selected = $selectedExpressionId !== null && baseId === $selectedExpressionId;
          const isExtremeZoom = cam.state.zoom > 50000;
          if (
            !isExtremeZoom &&
            (eq.type === 'implicit' || eq.type === 'inequality') &&
            eq.glslExpr
          ) {
            webglEquations.push(eq);
          } else {
            cpuEquations.push(eq);
          }
        }

        webgl.clear();
        for (const eq of webglEquations) {
          webgl.drawEquation(
            eq.id,
            eq.glslExpr!,
            eq.operator!,
            eq.glslUniforms || [],
            eq.glslUniformsScope || currentScope,
            cam,
            webglCanvas.width,
            webglCanvas.height,
            eq.color
          );
        }

        ctx!.clearRect(0, 0, width, height);

        const colliders: ((x: number) => number)[] = [];
        for (const eq of cpuEquations) {
          if (eq.type === 'explicit' && eq.fnExplicit) {
            const compiledFn = eq.fnExplicit;
            colliders.push((x: number) => Number(compiledFn(x, currentScope)));
          }
        }

        if (!$tickerActive || $timeState.t === 0) {
          physicsEngine.reset();
        } else {
          physicsEngine.step(dt, 5, colliders);
        }

        currentPois = plotExpressions(
          ctx!,
          cpuEquations,
          cam,
          width,
          height,
          currentScope,
          themeColors,
          $settings.gridType,
          dt
        );

        if ($activeTool === 'polygon' && toolState.polygonPoints.length > 0) {
          ctx!.beginPath();
          ctx!.strokeStyle = themeColors.text;
          ctx!.lineWidth = 2;
          let started = false;
          for (const ptName of toolState.polygonPoints) {
            const coords = resolveScopePoint(currentScope[ptName.replace(/[{}]/g, '')]);
            if (!coords) continue;
            const sp = cam.mathToScreen(coords.x, coords.y, width, height);
            if (!started) {
              ctx!.moveTo(sp.x, sp.y);
              started = true;
            } else {
              ctx!.lineTo(sp.x, sp.y);
            }
          }
          if (started) {
            const rect = canvas.getBoundingClientRect();
            if (currentMouseX > 0 && currentMouseY > 0) {
              ctx!.lineTo(currentMouseX - rect.left, currentMouseY - rect.top);
            }
            ctx!.stroke();
          }
        }

        for (const table of activeTables) {
          if (!table.visible || !table.points) continue;
          ctx!.fillStyle = table.color;
          for (const p of table.points) {
            if (p.x === null || p.y === null) continue;
            const screenP = cam.mathToScreen(p.x, p.y, width, height);
            ctx!.beginPath();
            ctx!.arc(screenP.x, screenP.y, 6, 0, Math.PI * 2);
            ctx!.fill();
          }
        }
      } catch (e) {
        Logger.error('GraphCanvas', 'Error in render frame.', e);
      } finally {
        ctx!.restore();
      }

      if ($isRecording && compositeCtx && compositeCanvas) {
        if (compositeCanvas.width !== canvas.width || compositeCanvas.height !== canvas.height) {
          compositeCanvas.width = canvas.width;
          compositeCanvas.height = canvas.height;
        }
        compositeCtx.fillStyle = themeColors.bg;
        compositeCtx.fillRect(0, 0, compositeCanvas.width, compositeCanvas.height);
        compositeCtx.drawImage(webglCanvas, 0, 0);
        compositeCtx.drawImage(canvas, 0, 0);
      }

      animationFrameId = requestAnimationFrame(render);
    }

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  });

  onDestroy(() => {
    unsubscribeCam();
    unsubStartRec();
    unsubStopRec();
  });

  /**
   * @brief Handles pointer press for point dragging, CAD tool construction, selection, and pan/pinch initiation.
   * @param e Pointer event triggered on the foreground canvas.
   */
  function handlePointerDown(e: PointerEvent): void {
    if (hoveredPointId) {
      selectedExpressionId.set(hoveredPointId.split('_')[0]);
      if ($activeTool === 'move') {
        draggingPointId = hoveredPointId;
        canvas.setPointerCapture?.(e.pointerId);
        return;
      }
    }

    const rect = canvas.getBoundingClientRect();
    const mathP = cam.screenToMath(
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height
    );

    const consumed = handleToolPointerDown({
      tool: $activeTool,
      mathP,
      zoom: cam.state.zoom,
      equations: lastEquationsToDraw,
      scope: lastScope,
      expressions: get(expressions),
      hoveredPointId,
      hoveredCurveId,
      state: toolState,
      addExpression: (text) => expressions.addExpression(text),
      removeExpression: (id) => expressions.removeExpression(id),
      selectExpression: (id) => selectedExpressionId.set(id),
    });

    if (consumed) return;

    canvas.setPointerCapture?.(e.pointerId);
    activePointers.set(e.pointerId, e);
    if (activePointers.size === 1) {
      isDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    } else if (activePointers.size === 2) {
      isDragging = false;
      const pts = Array.from(activePointers.values());
      lastPinchDistance = Math.hypot(
        pts[0].clientX - pts[1].clientX,
        pts[0].clientY - pts[1].clientY
      );
      lastPinchCenter = {
        x: (pts[0].clientX + pts[1].clientX) / 2,
        y: (pts[0].clientY + pts[1].clientY) / 2,
      };
    }
  }

  /**
   * @brief Handles pointer movement for dragging points, updating hover/POI tooltips, panning, and pinch-zooming.
   * @param e Pointer move event triggered on the foreground canvas.
   */
  function handlePointerMove(e: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    currentMouseX = e.clientX;
    currentMouseY = e.clientY;

    if (draggingPointId) {
      const rawMath = cam.screenToMath(
        e.clientX - rect.left,
        e.clientY - rect.top,
        rect.width,
        rect.height
      );
      const mathP = snapMathPoint(rawMath, cam.state.zoom);

      if (draggingPointId.includes('_pt_')) {
        const [tableId, , indexStr] = draggingPointId.split('_');
        const ptIndex = parseInt(indexStr, 10);
        const expr = $expressions.find((ex) => ex.id === tableId);
        if (expr && expr.type === 'table') {
          expressions.updateTablePoint(
            tableId,
            ptIndex,
            parseFloat(mathP.x.toFixed(2)),
            parseFloat(mathP.y.toFixed(2))
          );
        }
      } else {
        const eq = lastEquationsToDraw.find((item) => item.id === draggingPointId);
        if (eq) {
          const expr = $expressions.find((ex) => ex.id === eq.id);
          let newText = eq.name
            ? `${eq.name} = [${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)}]`
            : `[${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)}]`;
          if (expr && expr.text.includes('PointOn')) {
            const match = expr.text.match(
              /(PointOn\s*\([^,]+)(?:,\s*[-\d.]+\s*,\s*[-\d.]+\s*)?\)/i
            );
            if (match) {
              newText = eq.name
                ? `${eq.name} = ${match[1]}, ${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)})`
                : `${match[1]}, ${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)})`;
            }
          }
          expressions.updateText(eq.id, newText, newText);
        }
      }
      return;
    }

    if (!isDragging && activePointers.size === 0) {
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const mathP = cam.screenToMath(localX, localY, rect.width, rect.height);

      const ptHit = hitTestPoint(lastEquationsToDraw, lastScope, mathP, cam.state.zoom, 15, {
        draggableOnly: $activeTool === 'move',
      });
      const tableHit = ptHit ? null : hitTestTablePoint($expressions, mathP, cam.state.zoom, 15);
      const foundPoint = ptHit?.id ?? tableHit?.compositeId ?? null;

      let foundCurve: string | null = null;
      if (!foundPoint) {
        const curveHit = hitTestCurve(lastEquationsToDraw, lastScope, mathP, cam.state.zoom, 12, {
          includeImplicitAndParametric: true,
        });
        foundCurve = curveHit?.id ?? null;
      }

      hoveredPointId = foundPoint;
      hoveredCurveId = foundCurve;

      activeTooltip =
        !foundPoint && $activeTool === 'move'
          ? hitTestPoi(
              currentPois,
              cam,
              localX,
              localY,
              rect.left,
              rect.top,
              rect.width,
              rect.height,
              15
            )
          : null;

      canvas.style.cursor = hoveredPointId || hoveredCurveId || activeTooltip ? 'pointer' : 'grab';
      return;
    }

    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, e);

    if (activePointers.size === 1 && isDragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;

      camera.update((state) => ({
        ...state,
        x: state.x - dx / state.zoom,
        y: state.y + dy / state.zoom,
      }));
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const currentDistance = Math.hypot(
        pts[0].clientX - pts[1].clientX,
        pts[0].clientY - pts[1].clientY
      );
      const currentCenter = {
        x: (pts[0].clientX + pts[1].clientX) / 2,
        y: (pts[0].clientY + pts[1].clientY) / 2,
      };
      const dx = currentCenter.x - lastPinchCenter.x;
      const dy = currentCenter.y - lastPinchCenter.y;
      const safeLastDistance = lastPinchDistance === 0 ? 1 : lastPinchDistance;
      const zoomFactor = currentDistance / safeLastDistance;
      const mathBefore = cam.screenToMath(
        currentCenter.x - rect.left,
        currentCenter.y - rect.top,
        rect.width,
        rect.height
      );

      camera.update((state) => {
        const newZoom = Math.max(1, state.zoom * zoomFactor);
        return {
          x: mathBefore.x - (currentCenter.x - rect.left - rect.width / 2) / newZoom - dx / newZoom,
          y: mathBefore.y + (currentCenter.y - rect.top - rect.height / 2) / newZoom + dy / newZoom,
          zoom: newZoom,
        };
      });

      lastPinchDistance = currentDistance;
      lastPinchCenter = currentCenter;
    }
  }

  /**
   * @brief Releases active point dragging or pan/pinch pointer tracking.
   * @param e Pointer up/cancel/leave event.
   */
  function handlePointerUp(e: PointerEvent): void {
    if (draggingPointId) {
      draggingPointId = null;
      return;
    }

    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) {
      isDragging = false;
    } else if (activePointers.size === 1) {
      const remaining = Array.from(activePointers.values())[0];
      isDragging = true;
      lastMouseX = remaining.clientX;
      lastMouseY = remaining.clientY;
    }
  }

  /**
   * @brief Zooms the viewport toward the cursor position on mouse wheel scroll.
   * @param e Non-passive wheel event.
   */
  function handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    const mathBefore = cam.screenToMath(mouseX, mouseY, rect.width, rect.height);

    camera.update((state) => {
      const newZoom = Math.max(1, state.zoom * zoomFactor);
      return {
        x: mathBefore.x - (mouseX - rect.width / 2) / newZoom,
        y: mathBefore.y + (mouseY - rect.height / 2) / newZoom,
        zoom: newZoom,
      };
    });
  }

  /** @brief Zooms the viewport camera inward by 20%. */
  function zoomIn(): void {
    camera.update((state) => ({ ...state, zoom: state.zoom * 1.2 }));
  }

  /** @brief Zooms the viewport camera outward by 20% down to minimum zoom 1. */
  function zoomOut(): void {
    camera.update((state) => ({ ...state, zoom: Math.max(1, state.zoom * 0.8) }));
  }

  /** @brief Resets viewport camera coordinates to origin with default zoom 50. */
  function resetView(): void {
    camera.update(() => ({ x: 0, y: 0, zoom: 50 }));
  }
</script>

<div class="canvas-container" bind:this={container}>
  <canvas class="webgl-layer" bind:this={webglCanvas}></canvas>
  <canvas
    class="canvas-layer"
    bind:this={canvas}
    on:pointerdown={handlePointerDown}
    on:pointermove={handlePointerMove}
    on:pointerup={handlePointerUp}
    on:pointercancel={handlePointerUp}
    on:pointerleave={handlePointerUp}
    on:wheel|nonpassive={handleWheel}
  ></canvas>

  <div class="zoom-controls">
    <button type="button" on:click={zoomIn} aria-label="Zoom In">➕</button>
    <button type="button" on:click={zoomOut} aria-label="Zoom Out">➖</button>
    <button type="button" on:click={resetView} aria-label="Reset View">🏠</button>
  </div>

  <Timeline />

  {#if activeTooltip}
    <div
      class="poi-tooltip"
      style="left: {activeTooltip.screenX}px; top: {activeTooltip.screenY}px;"
    >
      {activeTooltip.text}
    </div>
  {/if}
</div>

<style>
  .canvas-container {
    flex: 1;
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .webgl-layer,
  .canvas-layer {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
  }
  .canvas-layer {
    pointer-events: auto;
    z-index: 2;
    cursor: grab;
    touch-action: none;
  }
  .canvas-layer:active {
    cursor: grabbing;
  }
  .zoom-controls {
    position: absolute;
    bottom: 24px;
    right: 24px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    z-index: 10;
  }
  .zoom-controls button {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 8px;
    width: 40px;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    transition: all 0.2s;
    font-size: 1.2rem;
    color: var(--text-primary);
  }
  .zoom-controls button:hover {
    background: var(--bg-surface-hover, var(--border-color));
    transform: translateY(-2px);
  }

  @media (max-width: 768px) {
    .zoom-controls {
      display: none;
    }
  }

  .webgl-layer {
    pointer-events: none;
    z-index: 1;
  }
  .poi-tooltip {
    position: absolute;
    transform: translate(-50%, -150%);
    background-color: var(--bg-surface);
    backdrop-filter: var(--backdrop-blur);
    -webkit-backdrop-filter: var(--backdrop-blur);
    color: var(--text-primary);
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid var(--border-color);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    font-size: 0.85rem;
    font-family: 'Computer Modern', serif;
    pointer-events: none;
    white-space: nowrap;
    z-index: 20;
  }
</style>
