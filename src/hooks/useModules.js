import { useSyncStore } from '../stores/syncStore';

// Modules actifs par défaut côté serveur : tant que la liste n'est pas encore chargée
// (premier lancement, hors ligne), on ne grise rien. Le serveur refuse de toute façon
// l'accès à un module désactivé par l'admin.
export function useModules() {
  const modules = useSyncStore((s) => s.modules);
  return {
    modules,
    has: (key) => (modules ? Boolean(modules[key]) : true),
  };
}
