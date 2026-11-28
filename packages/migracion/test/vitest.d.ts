import 'vitest'

declare module 'vitest' {
  export interface ProvidedContext {
    urlBase: string
  }
}
