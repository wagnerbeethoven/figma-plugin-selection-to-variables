import type { Locale } from "./i18n";

const labels = {
  en: { colors: "Colors", paletteTokens: "Palette & tokens", palette: "Palette", tokens: "Tokens", token: "Token", value: "Value", reference: "Primitive / group", typography: "Typography", fontsScale: "Fonts & scale", families: "Font families", typeScale: "Typography scale", sample: "Sample", name: "Name", size: "Size", weight: "Weight", lineHeight: "Line height", scalesEffects: "Scales & effects", radius: "Corner radius", spacing: "Spacing", effects: "Shadows & effects", fonts: "Loading fonts…", generating: "Generating: {section}…", result: "{count} documentation frames created.", missing: "Unavailable fonts (samples use Inter):", failed: "Generation interrupted. {count} frames created." },
  "pt-BR": { colors: "Cores", paletteTokens: "Paleta & tokens", palette: "Paleta", tokens: "Tokens", token: "Token", value: "Valor", reference: "Primitivo / grupo", typography: "Tipografia", fontsScale: "Fontes & escala", families: "Famílias tipográficas", typeScale: "Escala tipográfica", sample: "Amostra", name: "Nome", size: "Tamanho", weight: "Peso", lineHeight: "Altura de linha", scalesEffects: "Escalas & efeitos", radius: "Raios dos cantos", spacing: "Espaçamento", effects: "Sombras & efeitos", fonts: "Carregando fontes…", generating: "Gerando: {section}…", result: "{count} frames de documentação criados.", missing: "Fontes indisponíveis (amostras usam Inter):", failed: "Geração interrompida. {count} frames criados." },
  es: { colors: "Colores", paletteTokens: "Paleta y tokens", palette: "Paleta", tokens: "Tokens", token: "Token", value: "Valor", reference: "Primitivo / grupo", typography: "Tipografía", fontsScale: "Fuentes y escala", families: "Familias tipográficas", typeScale: "Escala tipográfica", sample: "Muestra", name: "Nombre", size: "Tamaño", weight: "Peso", lineHeight: "Altura de línea", scalesEffects: "Escalas y efectos", radius: "Radios de esquina", spacing: "Espaciado", effects: "Sombras y efectos", fonts: "Cargando fuentes…", generating: "Generando: {section}…", result: "{count} frames de documentación creados.", missing: "Fuentes no disponibles (muestras usan Inter):", failed: "Generación interrumpida. {count} frames creados." }
};

export function guideText(key: keyof typeof labels.en, locale: Locale, vars: Record<string, string | number> = {}) {
  let text: string = (labels[locale] ?? labels.en)[key];
  for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}
