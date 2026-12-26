/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next.js 14 이미지 최적화 API의 알려진 취약점을 피하기 위해 끈다
  images: { unoptimized: true },
};

export default nextConfig;
