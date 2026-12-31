/** What the mirror takes over as it is. The installers and compose files too: those of earlier releases fetch them there. */
export const TAKEN = [
  /^LICENSE\.md$/,
  /^\.gitattributes$/,
  /^\.gitignore$/,
  /^(manifest|versions|tsconfig\.base)\.json$/,
  /^docker-compose(\.backup)?\.yml$/,
  /^docs\/(server|backup)\.env$/,
  /^install\//,
  /^packages\/shared\/(src\/|tsconfig\.json$)/,
  /^packages\/plugin\/(src\/|styles\.css$|manifest\.json$|versions\.json$|tsconfig\.json$|esbuild\.config\.mjs$)/
]
