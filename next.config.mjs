/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // node:sqlite + imapflow must stay outside the bundler (native / dynamic requires)
  serverExternalPackages: ['imapflow', 'mailparser'],
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: false },
  experimental: {
    // allow the Arena live-preview proxy host + any VPS domain
    serverActions: { allowedOrigins: ['*'] },
  },
  async headers() {
    return [
      {
        // The autofill bookmarklet / extension reads this endpoint cross-origin.
        source: '/api/autofill/:token*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET,POST,OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization' },
        ],
      },
    ];
  },
};

export default nextConfig;
