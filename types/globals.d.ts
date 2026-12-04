// Names the type checker cannot see on its own. Used only by npm run typecheck.
declare const chrome: any;
declare const __VERSION__: string;
declare module '*.css' { const text: string; export default text; }
declare module '*.svg' { const text: string; export default text; }

// Set on the window by each platform's start-up code, and read by the shared UI.
interface Window {
  arcPlatform?: any;
  arcPopup?: any;
  __arcSnippets?: any;
}
// The desktop app marks a real quit, so closing the dashboard window only hides it.
declare namespace Electron {
  interface App {
    isQuitting?: boolean;
  }
}
