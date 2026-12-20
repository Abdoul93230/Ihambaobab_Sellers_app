module.exports = function (api) {
  api.cache(true);
  // babel-preset-expo ajoute lui-même le plugin worklets (Reanimated 4) depuis le SDK 54
  return {
    presets: ['babel-preset-expo'],
  };
};
