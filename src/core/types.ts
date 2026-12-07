/**
 * @file types.ts
 * @brief Global domain type definitions for the Vectoria application.
 * @details Defines shared interfaces for mathematical expressions, compiled equations, geometric primitives, rendering styles, and camera viewports. Separating these definitions prevents circular dependencies between math compilers, renderers, and state stores.
 */

/**
 * @brief Represents a user-defined mathematical expression, text annotation, or data table.
 */
export interface Expression {
  /** @brief Globally unique identifier for the expression. */
  id: string;
  /** @brief Optional parent folder identifier. */
  folderId?: string;
  /** @brief Structural kind of the expression entry. */
  type?: 'math' | 'table' | 'text';
  /** @brief Raw ASCII-math expression string. */
  text: string;
  /** @brief LaTeX representation used by MathLive for typesetting. */
  latex: string;
  /** @brief Relational operator for inequalities and implicit curves. */
  operator?: '=' | '<' | '>' | '<=' | '>=';
  /** @brief Legacy flag indicating rich text annotation mode. */
  isText?: boolean;
  /** @brief Hexadecimal stroke/fill color code. */
  color: string;
  /** @brief Visibility toggle for canvas rendering. */
  visible: boolean;
  /** @brief Column variable name for X values in table expressions. */
  xCol?: string;
  /** @brief Column variable name for Y values in table expressions. */
  yCol?: string;
  /** @brief Tabular coordinate pairs with nullable empty row entries. */
  points?: { x: number | null; y: number | null }[];
  /** @brief Stroke width in pixels when plotting curves. */
  lineWidth?: number;
  /** @brief Fitted regression parameter map. */
  regressionParams?: Record<string, number>;
  /** @brief Coefficient of determination (R^2) for regression fits. */
  regressionRSquared?: number;
  /** @brief Formatted evaluation summary displayed beneath the input row. */
  substitutedResult?: string;
  /** @brief Stroke dash style used during 2D plotting. */
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  /** @brief Marker shape used when rendering discrete points. */
  pointStyle?: 'circle' | 'cross' | 'diamond';
}

/**
 * @brief Represents viewport pan and zoom state in mathematical coordinates.
 */
export interface CameraState {
  /** @brief X coordinate of the viewport center in mathematical units. */
  x: number;
  /** @brief Y coordinate of the viewport center in mathematical units. */
  y: number;
  /** @brief Scale factor measured in CSS pixels per mathematical unit. */
  zoom: number;
}

/**
 * @brief Represents a collapsible folder grouping expressions in the sidebar.
 */
export interface Folder {
  /** @brief Globally unique folder identifier. */
  id: string;
  /** @brief User-editable display title. */
  title: string;
  /** @brief Collapse state of the folder contents. */
  collapsed: boolean;
  /** @brief Accent color assigned to the folder border. */
  color: string;
}

/**
 * @brief Categorization of compiled mathematical and geometric entities.
 */
export type EquationType =
  | 'explicit'
  | 'implicit'
  | 'inequality'
  | 'point'
  | 'parametric'
  | 'integral'
  | 'segment'
  | 'polygon'
  | 'circle'
  | 'line'
  | 'ellipse'
  | 'conic'
  | 'regression'
  | 'action'
  | 'transform'
  | 'label'
  | 'vectorField'
  | 'physicsNode'
  | 'physicsLink'
  | 'fourier'
  | 'voronoi'
  | 'delaunay';

/**
 * @brief Numeric 2D coordinate vector.
 */
export interface Point2D {
  /** @brief Horizontal mathematical coordinate. */
  x: number;
  /** @brief Vertical mathematical coordinate. */
  y: number;
}

/**
 * @brief Evaluatable point payload supporting scalars, arrays, or MathJS matrices.
 */
export interface PointValue {
  /** @brief X coordinate value or array of X coordinates. */
  x: unknown;
  /** @brief Y coordinate value or array of Y coordinates. */
  y: unknown;
}

/**
 * @brief Parametric line representation defined by origin and direction vector.
 */
export interface LineParametric {
  /** @brief Origin X coordinate on the line. */
  px: number;
  /** @brief Origin Y coordinate on the line. */
  py: number;
  /** @brief Direction vector X component. */
  dx: number;
  /** @brief Direction vector Y component. */
  dy: number;
}

/**
 * @brief Implicit line representation in standard form ax + by + c = 0.
 */
export interface LineImplicit {
  /** @brief Coefficient of x. */
  a: number;
  /** @brief Coefficient of y. */
  b: number;
  /** @brief Constant offset term. */
  c: number;
}

/**
 * @brief Union of supported line geometry representations.
 */
export type LineGeometry = LineParametric | LineImplicit;

/**
 * @brief Line segment defined by two endpoints.
 */
export interface SegmentGeometry {
  /** @brief Start X coordinate. */
  x1: number;
  /** @brief Start Y coordinate. */
  y1: number;
  /** @brief End X coordinate. */
  x2: number;
  /** @brief End Y coordinate. */
  y2: number;
}

/**
 * @brief Circle defined by center and radius.
 */
export interface CircleGeometry {
  /** @brief Center X coordinate. */
  cx: number;
  /** @brief Center Y coordinate. */
  cy: number;
  /** @brief Circle radius. */
  r: number;
}

/**
 * @brief Axis-aligned ellipse defined by center and semi-axes.
 */
export interface EllipseGeometry {
  /** @brief Center X coordinate. */
  cx: number;
  /** @brief Center Y coordinate. */
  cy: number;
  /** @brief Horizontal semi-axis length. */
  rx: number;
  /** @brief Vertical semi-axis length. */
  ry: number;
}

/**
 * @brief General quadratic conic section coefficients ax^2 + bxy + cy^2 + dx + ey + f = 0.
 */
export interface ConicCoeffs {
  /** @brief Coefficient of x^2. */
  a: number;
  /** @brief Coefficient of xy. */
  b: number;
  /** @brief Coefficient of y^2. */
  c: number;
  /** @brief Coefficient of x. */
  d: number;
  /** @brief Coefficient of y. */
  e: number;
  /** @brief Constant term. */
  f: number;
}

/**
 * @brief Canvas text annotation payload.
 */
export interface LabelGeometry {
  /** @brief Anchor X coordinate. */
  x: number;
  /** @brief Anchor Y coordinate. */
  y: number;
  /** @brief Label text content. */
  text: string;
}

/**
 * @brief 2D vector field velocity sample.
 */
export interface VectorSample {
  /** @brief Horizontal velocity component. */
  dx: number;
  /** @brief Vertical velocity component. */
  dy: number;
}

/**
 * @brief Physics node or constraint descriptor returned by compiled physics expressions.
 */
export interface PhysicsItem {
  /** @brief Unique node identifier when describing a particle node. */
  id?: string;
  /** @brief Initial or pinned X coordinate. */
  x?: number;
  /** @brief Initial or pinned Y coordinate. */
  y?: number;
  /** @brief True if the node position is fixed in space. */
  pinned?: boolean;
  /** @brief First endpoint node ID for distance constraints. */
  nodeA?: string;
  /** @brief Second endpoint node ID for distance constraints. */
  nodeB?: string;
  /** @brief Target rest length for distance constraints. */
  length?: number;
}

/**
 * @brief Definition of a single-parameter user-declared mathematical function.
 */
export interface CustomFunctionDef {
  /** @brief Formal parameter symbol name. */
  param: string;
  /** @brief Raw expression body string. */
  body: string;
}

/**
 * @brief Registry mapping custom function names to their definitions.
 */
export type CustomFunctionMap = Record<string, CustomFunctionDef>;

/**
 * @brief Result returned by the numerical regression solver.
 */
export interface RegressionResult {
  /** @brief Optimized parameter values keyed by symbol name. */
  params: Record<string, number>;
  /** @brief Goodness-of-fit R^2 statistic. */
  rSquared: number;
}

/**
 * @brief Result produced by executing a state mutation action expression.
 */
export interface ActionResult {
  /** @brief Target slider variable name to mutate. */
  target: string;
  /** @brief Computed new value for the target variable. */
  value: unknown;
}

/**
 * @brief Runtime evaluation scope mapping variable names to numbers, arrays, or geometry objects.
 */
export type EvaluationScope = Record<string, unknown>;

/**
 * @brief Compiled runtime representation produced by the math and geometry compilers.
 */
export interface CompiledEquationData {
  /** @brief Classification driving rendering and evaluation behavior. */
  type: EquationType;
  /** @brief Relational operator for implicit inequalities or equations. */
  operator?: string;
  /** @brief External variable symbols referenced by the expression. */
  vars: string[];
  /** @brief Optional assigned variable or object identifier. */
  name?: string;
  /** @brief Whether motion trails should be rendered over time. */
  isTraced?: boolean;
  /** @brief Whether the plotted point supports interactive dragging on the canvas. */
  isDraggable?: boolean;
  /** @brief Explicit evaluator y = f(x, scope). */
  fnExplicit?: (x: number, scope: EvaluationScope) => unknown;
  /** @brief Implicit scalar field evaluator f(x, y, scope). */
  fnImplicit?: (x: number, y: number, scope: EvaluationScope) => number;
  /** @brief Point evaluator returning single, multiple, or null coordinates. */
  pointData?: (scope: EvaluationScope) => PointValue | Point2D[] | null;
  /** @brief Parametric curve evaluator (x(t), y(t)). */
  fnParametric?: (t: number, scope: EvaluationScope) => PointValue;
  /** @brief Parametric parameter sweep bounds [min, max]. */
  paramBounds?: [number, number];
  /** @brief Definite integral integration limits evaluator. */
  boundsFn?: (scope: EvaluationScope) => [number, number];
  /** @brief Line segment endpoint evaluator. */
  segmentData?: (scope: EvaluationScope) => SegmentGeometry | null;
  /** @brief Single or multi-line geometry evaluator. */
  lineData?: (scope: EvaluationScope) => LineGeometry | LineGeometry[] | null;
  /** @brief Ellipse geometry evaluator. */
  ellipseData?: (scope: EvaluationScope) => EllipseGeometry | null;
  /** @brief General conic coefficients evaluator. */
  conicData?: (scope: EvaluationScope) => ConicCoeffs | null;
  /** @brief Polygon vertex array evaluator. */
  polygonData?: (scope: EvaluationScope) => Point2D[] | null;
  /** @brief Circle geometry evaluator. */
  circleData?: (scope: EvaluationScope) => CircleGeometry | null;
  /** @brief Standalone constant/matrix evaluator. */
  constantValue?: (scope: EvaluationScope) => unknown;
  /** @brief Nonlinear regression optimizer callback. */
  regressionSolve?: (
    scope: EvaluationScope,
    prevParams?: Record<string, number>
  ) => RegressionResult | null;
  /** @brief State action evaluator (target -> expr). */
  actionExecute?: (scope: EvaluationScope) => ActionResult | null;
  /** @brief Formatted evaluation suffix string. */
  evaluatedExpression?: string;
  /** @brief Global 2D linear transformation matrix evaluator. */
  transformExecute?: (scope: EvaluationScope) => number[][] | null;
  /** @brief Canvas text label evaluator. */
  labelData?: (scope: EvaluationScope) => LabelGeometry | null;
  /** @brief Vector field velocity evaluator at (x, y). */
  vectorData?: (x: number, y: number, scope: EvaluationScope) => VectorSample | null;
  /** @brief Physics node/link/cloth generator evaluator. */
  physicsData?: (scope: EvaluationScope) => PhysicsItem | PhysicsItem[] | null;
  /** @brief Point-cloud dataset extractor for Fourier, Voronoi, and Delaunay plots. */
  dataFn?: (scope: EvaluationScope) => unknown[] | null;
  /** @brief Compiled GLSL fragment body expression. */
  glslExpr?: string;
  /** @brief Uniform names required by the compiled GLSL expression. */
  glslUniforms?: string[];
}

/**
 * @brief Render-ready equation descriptor combining compiled math logic with UI styling.
 */
export interface CompiledEquation extends CompiledEquationData {
  /** @brief Expression identifier (or family instance id `<baseId>_<index>`). */
  id: string;
  /** @brief Rendering stroke or marker color. */
  color: string;
  /** @brief Stroke thickness in pixels. */
  lineWidth?: number;
  /** @brief Stroke dash style. */
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  /** @brief Discrete point marker style. */
  pointStyle?: 'circle' | 'cross' | 'diamond';
  /** @brief Whether this item is currently selected in the UI. */
  selected?: boolean;
  /** @brief Cached evaluation string used to avoid redundant store updates. */
  _substitutedResult?: string;
  /** @brief Cached fitted regression parameters for warm-starting optimization. */
  _regressionParams?: Record<string, number>;
  /** @brief Per-instance override scope used when rendering family expansions in WebGL. */
  glslUniformsScope?: EvaluationScope;
}

/**
 * @brief Color palette passed to Canvas 2D grid and label renderers.
 */
export interface ThemeColors {
  /** @brief Major axes stroke color. */
  major: string;
  /** @brief Minor grid lines stroke color. */
  minor: string;
  /** @brief Axis tick and label text color. */
  text: string;
  /** @brief Canvas background color. */
  bg: string;
}

/**
 * @brief Special curve intersection or intercept marker identified on canvas.
 */
export interface PointOfInterest {
  /** @brief Mathematical X coordinate. */
  x: number;
  /** @brief Mathematical Y coordinate. */
  y: number;
  /** @brief Classification such as 'root', 'intersection', or 'y-intercept'. */
  type: string;
}

/**
 * @brief Compiled MathJS expression evaluator handle.
 */
export interface CompiledAstCode {
  /** @brief Evaluates the compiled expression under an optional scope. */
  evaluate: (scope?: EvaluationScope) => unknown;
}

/**
 * @brief Structural representation of a parsed MathJS AST node.
 */
export interface MathAstNode {
  /** @brief MathJS AST node type identifier. */
  type: string;
  /** @brief Identifier symbol or function name. */
  name?: string;
  /** @brief Constant or string literal value. */
  value?: unknown;
  /** @brief Operator glyph (e.g. '+', '*', '^'). */
  op?: string;
  /** @brief Function target symbol or operator function identifier. */
  fn?: string | { name: string };
  /** @brief Child argument nodes for operator or function calls. */
  args?: MathAstNode[];
  /** @brief Inner expression node for ParenthesisNode wrappers. */
  content?: MathAstNode;
  /** @brief Predicate node for ConditionalNode expressions. */
  condition?: MathAstNode;
  /** @brief Branch evaluated when ConditionalNode predicate holds. */
  trueExpr?: MathAstNode;
  /** @brief Branch evaluated when ConditionalNode predicate is false. */
  falseExpr?: MathAstNode;
  /** @brief Flag set on SymbolNode instances. */
  isSymbolNode?: boolean;
  /** @brief Flag set on ConstantNode instances. */
  isConstantNode?: boolean;
  /** @brief Flag set on StringNode/constant string instances. */
  isStringNode?: boolean;
  /** @brief Flag set on OperatorNode instances. */
  isOperatorNode?: boolean;
  /** @brief Flag set on FunctionNode instances. */
  isFunctionNode?: boolean;
  /** @brief Flag set on ParenthesisNode instances. */
  isParenthesisNode?: boolean;
  /** @brief Flag set on ConditionalNode instances. */
  isConditionalNode?: boolean;
  /** @brief Returns true when OperatorNode is unary. */
  isUnary?: () => boolean;
  /** @brief Shallowly clones this AST node. */
  clone: () => MathAstNode;
  /** @brief Compiles the AST node into an executable evaluator. */
  compile: () => CompiledAstCode;
  /** @brief Evaluates the AST node against an optional variable scope. */
  evaluate: (scope?: EvaluationScope) => unknown;
  /** @brief Traverses every node in the AST subtree. */
  traverse: (callback: (node: MathAstNode, path: string, parent: MathAstNode) => void) => void;
  /** @brief Recursively transforms nodes in the AST subtree. */
  transform: (
    callback: (node: MathAstNode, path: string, parent: MathAstNode) => MathAstNode
  ) => MathAstNode;
  /** @brief Converts the AST node back into canonical expression string form. */
  toString: () => string;
}

/**
 * @brief Structural union covering dynamic runtime geometry or matrix objects returned in evaluation scopes.
 */
export interface RawGeometryLike {
  /** @brief Point or vector X component. */
  x?: unknown;
  /** @brief Point or vector Y component. */
  y?: unknown;
  /** @brief Parametric line origin X. */
  px?: number;
  /** @brief Parametric line origin Y. */
  py?: number;
  /** @brief Parametric line direction X. */
  dx?: number;
  /** @brief Parametric line direction Y. */
  dy?: number;
  /** @brief Segment start X. */
  x1?: number;
  /** @brief Segment start Y. */
  y1?: number;
  /** @brief Segment end X. */
  x2?: number;
  /** @brief Segment end Y. */
  y2?: number;
  /** @brief Implicit line/conic coefficient a. */
  a?: number;
  /** @brief Implicit line/conic coefficient b. */
  b?: number;
  /** @brief Implicit line/conic coefficient c. */
  c?: number;
  /** @brief General conic coefficient d. */
  d?: number;
  /** @brief General conic coefficient e. */
  e?: number;
  /** @brief General conic coefficient f. */
  f?: number;
  /** @brief Circle/ellipse center X. */
  cx?: number;
  /** @brief Circle/ellipse center Y. */
  cy?: number;
  /** @brief Circle radius. */
  r?: number;
  /** @brief Ellipse horizontal semi-axis. */
  rx?: number;
  /** @brief Ellipse vertical semi-axis. */
  ry?: number;
  /** @brief MathJS Matrix conversion helper. */
  toArray?: () => unknown[];
}

/**
 * @brief Minimal structural contract for mounted `<math-field>` web components.
 */
export interface MathFieldElementLike extends HTMLElement {
  /** @brief Current LaTeX string held inside the math field. */
  value?: string;
  /** @brief Serializes the math field value in the requested output format (e.g. 'ascii-math'). */
  getValue?: (format?: string) => string;
  /** @brief Programmatically inserts a text or LaTeX snippet at the cursor. */
  insert?: (text: string) => void;
}
