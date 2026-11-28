import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Dynamic Expo config layering non-production cleartext / ATS settings on top of app.json
 * without introducing extra EXPO_PUBLIC_* keys into the client environment contract.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const isProduction =
    process.env.EAS_BUILD_PROFILE === 'production' ||
    process.env.APP_VARIANT === 'production' ||
    process.env.NODE_ENV === 'production';
  const allowCleartextDev = !isProduction;

  const basePlugins = (config.plugins ?? []).filter((entry) => {
    const pluginName = Array.isArray(entry) ? entry[0] : entry;
    return pluginName !== 'expo-build-properties';
  });

  const existingInfoPlist = config.ios?.infoPlist ?? {};

  return {
    ...config,
    name: config.name ?? 'Lyreo',
    slug: config.slug ?? 'lyreo',
    ios: {
      ...config.ios,
      infoPlist: {
        ...existingInfoPlist,
        NSAppTransportSecurity: allowCleartextDev
          ? {
              NSAllowsLocalNetworking: true,
              NSAllowsArbitraryLoadsInWebContent: true,
              NSExceptionDomains: {
                localhost: {
                  NSExceptionAllowsInsecureHTTPLoads: true,
                },
                '10.0.2.2': {
                  NSExceptionAllowsInsecureHTTPLoads: true,
                },
              },
            }
          : {
              NSAllowsLocalNetworking: false,
            },
      },
    },
    plugins: [
      ...basePlugins,
      [
        'expo-build-properties',
        {
          android: {
            usesCleartextTraffic: allowCleartextDev,
          },
        },
      ],
    ],
  };
};
