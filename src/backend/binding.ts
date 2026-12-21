
import { operation } from "./session";

export function recordFailure(target: string, field: string, error: unknown) {
  operation.failures.push({ target, field, reason: error instanceof Error ? error.message : String(error) });
}

export const fontLoads = new Map<string, Promise<void>>();

export function loadFont(font: FontName): Promise<void> {
  const key = JSON.stringify(font);
  let pending = fontLoads.get(key);
  if (!pending) { pending = figma.loadFontAsync(font); fontLoads.set(key, pending); }
  return pending;
}

export function safeBindTextRange(node: TextNode, field: "fontSize" | "lineHeight", variable: Variable): boolean {
  if (!node.characters.length) { recordFailure(node.name, field, "Text layer is empty."); return false; }
  try { node.setRangeBoundVariable(0, node.characters.length, field, variable); return true; }
  catch (error) { recordFailure(node.name, field, error); return false; }
}

export function safeBind(node: SceneNode, field: VariableBindableNodeField, variable: Variable): boolean {
  try {
    node.setBoundVariable(field, variable);
    return true;
  } catch (error) {
    recordFailure(node.name, field, error);
    return false;
  }
}

export function safeBindTextStyleVariable(style: TextStyle, field: VariableBindableTextField, variable: Variable) {
  try {
    style.setBoundVariable(field, variable);
  } catch (error) { recordFailure(style.name, field, error); }
}

export function safeBindEffectVariable(effect: Effect, field: VariableBindableEffectField, variable: Variable): Effect {
  try {
    return figma.variables.setBoundVariableForEffect(effect, field, variable);
  } catch (error) {
    recordFailure(effect.type, field, error);
    return effect;
  }
}
