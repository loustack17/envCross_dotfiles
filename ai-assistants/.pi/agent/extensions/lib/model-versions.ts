type Model = { provider: string; id: string };

/** Splits "gpt-6.2-sol" or "claude-haiku-5-5" into family and version. Ids with a date or another suffix do not match. */
function parse(id: string) {
  const match = /^([a-z]+-(?:[a-z]+-)?)(\d{1,2})(?:[.-](\d{1,2}))?(-[a-z]+)?$/.exec(id);
  return match ? { family: match[1] + (match[4] ?? ""), version: Number(match[2]) * 100 + Number(match[3] ?? 0) } : undefined;
}

export function newestOfFamily(provider: string, id: string, available: readonly Model[]): string {
  const current = parse(id);
  if (!current) return id;
  let newest = { id, version: current.version };
  for (const model of available) {
    const candidate = model.provider === provider ? parse(model.id) : undefined;
    if (candidate?.family === current.family && candidate.version > newest.version) newest = { id: model.id, version: candidate.version };
  }
  return newest.id;
}

/** Updates the settings in place and returns the changes as "old → new". */
export function upgradeModels(settings: any, available: readonly Model[]): string[] {
  const upgrades = new Set<string>();
  const upgrade = (provider: string, id: string) => {
    const newest = newestOfFamily(provider, id, available);
    if (newest !== id) upgrades.add(`${id} → ${newest}`);
    return newest;
  };
  const upgradeQualified = (model: string) => {
    const [, provider, id] = /^([^/]+)\/(.+)$/.exec(model) ?? [];
    return provider ? `${provider}/${upgrade(provider, id)}` : model;
  };
  // Pi silently falls back to another model when the default one is missing from enabledModels.
  if (settings.enabledModels) settings.enabledModels = [...new Set(settings.enabledModels.map(upgradeQualified))];
  if (settings.defaultProvider && settings.defaultModel) settings.defaultModel = upgrade(settings.defaultProvider, settings.defaultModel);
  for (const roles of Object.values<any>(settings.subagents?.agentOverridesByProvider ?? {})) {
    for (const role of Object.values<any>(roles)) {
      if (role.model) role.model = upgradeQualified(role.model);
    }
  }
  return [...upgrades];
}
