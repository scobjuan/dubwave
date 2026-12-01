// Lets the type-aware linter resolve single-file components imported from TypeScript;
// vue-tsc reads the real component types.
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent
  export default component
}
