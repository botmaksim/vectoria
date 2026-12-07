/**
 * @file externals.d.ts
 * @brief Ambient TypeScript declarations for third-party libraries lacking full TS typings.
 * @details Declares module interfaces for Nerdamer symbolic algebra submodules and global MathLive/Svelte custom elements.
 */

/** @brief Ambient module declaration for core Nerdamer CAS entry point. */
declare module 'nerdamer' {
  /** @brief Symbolic expression wrapper returned by Nerdamer APIs. */
  interface NerdamerExpression {
    /**
     * @brief Serializes the expression into plain algebraic string syntax.
     * @returns Expression string.
     */
    toString(): string;
    /**
     * @brief Converts the expression into TeX/LaTeX markup.
     * @returns LaTeX formatted expression string.
     */
    toTeX(): string;
  }
  /** @brief Callable Nerdamer CAS static API interface. */
  interface NerdamerStatic {
    (expr: string): NerdamerExpression;
    /**
     * @brief Computes the symbolic derivative of an expression with respect to a variable.
     * @param expr Algebraic expression string.
     * @param variable Differentiation variable name.
     * @returns Differentiated NerdamerExpression instance.
     */
    diff(expr: string, variable: string): NerdamerExpression;
  }
  /** @brief Default Nerdamer CAS entry point instance. */
  const nerdamer: NerdamerStatic;
  export default nerdamer;
}

/** @brief Ambient declaration for direct Nerdamer core submodule import. */
declare module 'nerdamer/nerdamer.core.js' {
  export { default } from 'nerdamer';
}

/** @brief Ambient side-effect module declaration for Nerdamer Algebra plugin. */
declare module 'nerdamer/Algebra.js' {}
/** @brief Ambient side-effect module declaration for Nerdamer Calculus plugin. */
declare module 'nerdamer/Calculus.js' {}
/** @brief Ambient side-effect module declaration for Nerdamer Solve plugin. */
declare module 'nerdamer/Solve.js' {}

/**
 * @brief Augment global Window interface for MathLive font configuration.
 */
interface Window {
  /** @brief Global MathLive configuration object storing `fontsDirectory`. */
  MathfieldElement?: {
    fontsDirectory?: string;
    [key: string]: unknown;
  };
}

/**
 * @brief Declare HTMLDialogElement closedBy progressive enhancement property.
 */
interface HTMLDialogElement {
  /** @brief Native light-dismiss behavior mode (`'any'`, `'closerequest'`, or `'none'`). */
  closedBy?: string;
}

/** @brief Svelte DOM intrinsic custom element typings. */
declare namespace svelteHTML {
  /** @brief Intrinsic HTML element attribute map extensions for Svelte templates. */
  interface IntrinsicElements {
    /** @brief MathLive `<math-field>` web component attributes. */
    'math-field': Record<string, unknown>;
  }
}
