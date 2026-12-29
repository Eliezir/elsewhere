declare module "*.py?raw" {
  const source: string;
  export default source;
}

declare module "*.mjs?raw" {
  const source: string;
  export default source;
}
