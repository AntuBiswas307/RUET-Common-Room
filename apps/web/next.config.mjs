/** @type {import('next').NextConfig} */
function resolveApiProxyTarget() {
  const raw = (process.env.API_PROXY_TARGET || 'http://localhost:4000')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/, '');

  if (!raw || !/^https?:\/\//i.test(raw)) {
    return null;
  }

  const clientUrl = (process.env.CLIENT_URL || '').trim().replace(/\/+$/, '');
  if (clientUrl && raw.toLowerCase() === clientUrl.toLowerCase()) {
    return null;
  }

  return raw;
}

const nextConfig = {
  transpilePackages: ['@ruet/shared'],
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
    ],
  },
  async rewrites() {
    const target = resolveApiProxyTarget();
    if (!target) {
      return [];
    }

    return [
      {
        source: '/api/:path*',
        destination: `${target}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
