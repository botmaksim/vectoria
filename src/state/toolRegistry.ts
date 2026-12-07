/**
 * @file toolRegistry.ts
 * @brief Centralized registry managing built-in and custom user-created UI tools.
 */

import { get, writable, type Writable } from 'svelte/store';
import { Logger } from '../utils/logger';
import { expressions } from './store';

/** @brief Target panel identifiers capable of hosting registered tools. */
export type ToolPanelTarget = 'cas' | 'geometry' | 'expression' | 'table';

/**
 * @brief Descriptor for a built-in or user-exported UI tool action.
 */
export interface ToolDefinition {
  /** @brief Unique tool identifier. */
  id: string;
  /** @brief Emoji or icon token rendered in the panel. */
  icon?: string;
  /** @brief Display label or i18n translation key. */
  label: string;
  /** @brief Tooltip description or i18n translation key. */
  description?: string;
  /** @brief Optional callback invoked when the tool is activated. */
  action?: () => void;
  /** @brief True when generated dynamically from a user expression. */
  isCustom?: boolean;
  /** @brief Expression snippet inserted when a custom tool runs. */
  macroTemplate?: string;
  /** @brief Panel where the custom tool resides. */
  targetPanel?: ToolPanelTarget;
}

/** @brief Tool descriptor specialized for the CAS panel. */
export type CasMode = ToolDefinition;

/** @brief Tool descriptor specialized for the Geometry Tools panel. */
export type GeometryTool = ToolDefinition;

/** @brief Tool descriptor specialized for the Expression List actions. */
export type ExpressionAction = ToolDefinition;

/** @brief Tool descriptor specialized for Data Table footers. */
export type TableAction = ToolDefinition;

/**
 * @brief Registry managing categorized tool stores and custom tool serialization.
 */
export class ToolRegistry {
  /** @brief Registered CAS operation modes store. */
  private casModes: Writable<CasMode[]> = writable([]);
  /** @brief Registered canvas geometry tool modes store. */
  private geometryTools: Writable<GeometryTool[]> = writable([]);
  /** @brief Registered sidebar expression action descriptors store. */
  private expressionActions: Writable<ExpressionAction[]> = writable([]);
  /** @brief Registered data-table analysis action descriptors store. */
  private tableActions: Writable<TableAction[]> = writable([]);

  /**
   * @brief Constructs the registry and populates default CAS, geometry, expression, and table toolsets.
   */
  constructor() {
    this.initializeDefaults();
  }

  /**
   * @brief Populates all default built-in tool categories.
   */
  private initializeDefaults(): void {
    this.registerCasMode({ id: 'simplify', label: 'Simplify', description: 'Simplify expression' });
    this.registerCasMode({ id: 'expand', label: 'Expand', description: 'Expand expression' });
    this.registerCasMode({ id: 'solve', label: 'Solve(x)', description: 'Solve for x' });
    this.registerCasMode({
      id: 'derivative',
      label: 'd/dx',
      description: 'Derivative with respect to x',
    });
    this.registerCasMode({
      id: 'integrate',
      label: '∫ dx',
      description: 'Integrate with respect to x',
    });

    this.registerGeometryTool({
      id: 'move',
      icon: '👆',
      label: 'tool_move',
      description: 'tool_move_desc',
    });
    this.registerGeometryTool({
      id: 'point',
      icon: '📍',
      label: 'tool_point',
      description: 'tool_point_desc',
    });
    this.registerGeometryTool({
      id: 'intersect',
      icon: '✖',
      label: 'tool_intersect',
      description: 'tool_intersect_desc',
    });
    this.registerGeometryTool({
      id: 'segment',
      icon: '📏',
      label: 'tool_segment',
      description: 'tool_segment_desc',
    });
    this.registerGeometryTool({
      id: 'line',
      icon: '➖',
      label: 'tool_line',
      description: 'tool_line_desc',
    });
    this.registerGeometryTool({
      id: 'polygon',
      icon: '🔺',
      label: 'tool_polygon',
      description: 'tool_polygon_desc',
    });
    this.registerGeometryTool({
      id: 'circle',
      icon: '⭕',
      label: 'tool_circle',
      description: 'tool_circle_desc',
    });
    this.registerGeometryTool({
      id: 'circle3pts',
      icon: '⨀',
      label: 'tool_circle3pts',
      description: 'tool_circle3pts_desc',
    });
    this.registerGeometryTool({
      id: 'midpoint',
      icon: '⨁',
      label: 'tool_midpoint',
      description: 'tool_midpoint_desc',
    });
    this.registerGeometryTool({
      id: 'perpBisector',
      icon: '⟂',
      label: 'tool_perp_bisect',
      description: 'tool_perp_bisect_desc',
    });
    this.registerGeometryTool({
      id: 'perpendicular',
      icon: '⊾',
      label: 'tool_perpendicular',
      description: 'tool_perpendicular_desc',
    });
    this.registerGeometryTool({
      id: 'parallel',
      icon: '∥',
      label: 'tool_parallel',
      description: 'tool_parallel_desc',
    });
    this.registerGeometryTool({
      id: 'conic',
      icon: '⬭',
      label: 'tool_conic',
      description: 'tool_conic_desc',
    });
    this.registerGeometryTool({
      id: 'angleBisector',
      icon: '⦜',
      label: 'tool_angle_bisect',
      description: 'tool_angle_bisect_desc',
    });
    this.registerGeometryTool({
      id: 'tangent',
      icon: '↗',
      label: 'tool_tangent',
      description: 'tool_tangent_desc',
    });
    this.registerGeometryTool({
      id: 'delete',
      icon: '🗑️',
      label: 'tool_delete',
      description: 'tool_delete_desc',
    });

    this.registerExpressionAction({
      id: 'add_expression',
      icon: 'add_svg',
      label: 'Expression',
    });
    this.registerExpressionAction({ id: 'add_text', icon: '📝', label: 'Text' });
    this.registerExpressionAction({ id: 'add_table', icon: 'table_svg', label: 'Table' });
    this.registerExpressionAction({ id: 'add_folder', icon: '📁', label: 'Folder' });

    this.registerTableAction({ id: 'add_column', icon: '+', label: 'Add Column' });
    this.registerTableAction({ id: 'clear_data', icon: '🗑', label: 'Clear' });
    this.registerTableAction({ id: 'fit_linear', icon: '', label: 'Fit Line' });
    this.registerTableAction({ id: 'fit_quad', icon: '', label: 'Fit Quad' });
    this.registerTableAction({ id: 'fit_exp', icon: '', label: 'Fit Exp' });
    this.registerTableAction({ id: 'fourier', icon: '', label: 'Fourier' });
    this.registerTableAction({ id: 'voronoi', icon: '', label: 'Voronoi' });
    this.registerTableAction({ id: 'delaunay', icon: '', label: 'Delaunay' });
  }

  /**
   * @brief Returns the reactive store of CAS panel modes.
   * @returns Writable store of CasMode definitions.
   */
  public getCasModes(): Writable<CasMode[]> {
    return this.casModes;
  }

  /**
   * @brief Returns the reactive store of geometry canvas tools.
   * @returns Writable store of GeometryTool definitions.
   */
  public getGeometryTools(): Writable<GeometryTool[]> {
    return this.geometryTools;
  }

  /**
   * @brief Returns the reactive store of expression-list actions.
   * @returns Writable store of ExpressionAction definitions.
   */
  public getExpressionActions(): Writable<ExpressionAction[]> {
    return this.expressionActions;
  }

  /**
   * @brief Returns the reactive store of data-table actions.
   * @returns Writable store of TableAction definitions.
   */
  public getTableActions(): Writable<TableAction[]> {
    return this.tableActions;
  }

  /**
   * @brief Registers a new CAS panel mode.
   * @param mode CAS mode definition.
   */
  public registerCasMode(mode: CasMode): void {
    this.casModes.update((modes) => [...modes, mode]);
  }

  /**
   * @brief Registers a new geometry canvas interaction tool.
   * @param tool Geometry tool definition.
   */
  public registerGeometryTool(tool: GeometryTool): void {
    this.geometryTools.update((tools) => [...tools, tool]);
  }

  /**
   * @brief Registers a new expression panel action.
   * @param action Expression action definition.
   */
  public registerExpressionAction(action: ExpressionAction): void {
    this.expressionActions.update((actions) => [...actions, action]);
  }

  /**
   * @brief Registers a new data table action.
   * @param action Table action definition.
   */
  public registerTableAction(action: TableAction): void {
    this.tableActions.update((actions) => [...actions, action]);
  }

  /**
   * @brief Creates and registers a reusable custom tool derived from an existing expression.
   * @param targetPanel Destination panel hosting the custom tool.
   * @param expressionId Source expression identifier in the `expressions` store.
   * @param customLabel Optional override label shown on the tool button.
   */
  public createCustomToolFromExpression(
    targetPanel: ToolPanelTarget,
    expressionId: string,
    customLabel?: string
  ): void {
    const sourceExpr = get(expressions).find((e) => e.id === expressionId);
    if (!sourceExpr || !sourceExpr.text) return;

    const label =
      customLabel || `Use: ${sourceExpr.text.split('=')[0] || sourceExpr.text.substring(0, 5)}`;
    const funcNameMatch = sourceExpr.text.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\(/);
    const macro = funcNameMatch ? `${funcNameMatch[1]}(x)` : `(${sourceExpr.text})`;

    const toolTemplate: ToolDefinition = {
      id: `custom_tool_${Date.now()}`,
      icon: '🔧',
      label,
      description: `Auto-generated custom function mapping to: ${sourceExpr.text}`,
      isCustom: true,
      macroTemplate: macro,
      targetPanel,
      action: () => {
        expressions.addExpression(macro);
      },
    };

    this.addToolToPanel(targetPanel, toolTemplate);
  }

  /**
   * @brief Appends a ToolDefinition to the store associated with `targetPanel`.
   * @param targetPanel Target panel identifier.
   * @param toolTemplate Tool definition to register.
   */
  private addToolToPanel(targetPanel: ToolPanelTarget, toolTemplate: ToolDefinition): void {
    switch (targetPanel) {
      case 'cas':
        this.registerCasMode(toolTemplate);
        break;
      case 'geometry':
        this.registerGeometryTool(toolTemplate);
        break;
      case 'expression':
        this.registerExpressionAction(toolTemplate);
        break;
      case 'table':
        this.registerTableAction(toolTemplate);
        break;
    }
  }

  /**
   * @brief Serializes all user-created custom tools across panels into formatted JSON.
   * @returns JSON string describing custom tools (without transient function callbacks).
   */
  public exportCustomTools(): string {
    const extractCustom = (tools: ToolDefinition[]) => tools.filter((t) => t.isCustom);
    const allCustomTools: ToolDefinition[] = [
      ...extractCustom(get(this.casModes)),
      ...extractCustom(get(this.geometryTools)),
      ...extractCustom(get(this.expressionActions)),
      ...extractCustom(get(this.tableActions)),
    ];
    const serialized = allCustomTools.map((t) => ({ ...t, action: undefined }));
    return JSON.stringify(serialized, null, 2);
  }

  /**
   * @brief Imports serialized custom tools from JSON and reconstructs their runtime actions.
   * @param jsonStr JSON string emitted by `exportCustomTools()`.
   */
  public importCustomTools(jsonStr: string): void {
    try {
      const tools = JSON.parse(jsonStr) as ToolDefinition[];
      if (!Array.isArray(tools)) return;
      tools.forEach((tool) => {
        if (!tool.isCustom || !tool.macroTemplate || !tool.targetPanel) return;

        tool.action = () => {
          expressions.addExpression(tool.macroTemplate!);
        };

        const targetStore = this.getStoreForPanel(tool.targetPanel);
        if (!get(targetStore).find((t) => t.id === tool.id)) {
          this.addToolToPanel(tool.targetPanel, tool);
        }
      });
    } catch (e) {
      Logger.error('ToolRegistry', 'Failed to import custom tools.', e);
    }
  }

  /**
   * @brief Resolves the backing Writable store for a given panel name.
   * @param panel Panel name.
   * @returns Matching Writable store.
   */
  private getStoreForPanel(panel: ToolPanelTarget): Writable<ToolDefinition[]> {
    switch (panel) {
      case 'cas':
        return this.casModes;
      case 'geometry':
        return this.geometryTools;
      case 'expression':
        return this.expressionActions;
      case 'table':
        return this.tableActions;
    }
  }
}

/** @brief Shared singleton ToolRegistry instance powering Sidebar and ToolsPanel. */
export const toolsRegistry = new ToolRegistry();
