// Names the type checker cannot see on its own. Used only by npm run typecheck.
declare const chrome: any;
declare const __VERSION__: string;
declare module '*.css' { const text: string; export default text; }
declare module '*.svg' { const text: string; export default text; }
