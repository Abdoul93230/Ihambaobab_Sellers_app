import { useSyncStore } from '../stores/syncStore';

// Modules actifs par défaut côté serveur : tant que la liste n'est pas encore chargée
// (premier lancement, hors ligne), on ne grise rien. Le serveur refuse de toute façon
// l'accès à un module non inclus dans le plan ou désactivé par l'admin.
export function useModules() {
  const modules = useSyncStore((s) => s.modules);
  const locked = modules?.__locked || {};
  return {
    modules,
    has: (key) => (modules ? Boolean(modules[key]) : true),
    // Plan requis si le module n'est pas inclus dans le plan actuel ('Pro', 'Business'), sinon null
    requiredPlan: (key) => (modules && !modules[key] ? locked[key] || null : null),
  };
}
