/** @type {import('next').NextConfig} */
const backendInternalUrl = (process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');

const nextConfig = {
  // ملاحظة: يتم قراءة rewrites وقت البناء (next build) وليس وقت التشغيل،
  // وهذا مقبول لأن عنوان الباك إند الداخلي (BACKEND_INTERNAL_URL) ثابت عادةً على نفس الخادم.
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendInternalUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
