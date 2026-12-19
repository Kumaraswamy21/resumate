const parserFiles = [
  "./node_modules/pdf-parse/**/*",
  "./node_modules/pdfjs-dist/**/*",
  "./node_modules/@napi-rs/canvas*/**/*",
  "./node_modules/tesseract.js/**/*",
  "./node_modules/tesseract.js-core/**/*",
  "./node_modules/@tesseract.js-data/eng/4.0.0/**/*",
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  experimental: {
    // The upload limit is 10 MiB. Leave room for the multipart envelope.
    serverActions: { bodySizeLimit: "11mb" },
    serverComponentsExternalPackages: [
      "pdf-parse",
      "pdfjs-dist",
      "@napi-rs/canvas",
      "mammoth",
      "tesseract.js",
    ],
    outputFileTracingIncludes: {
      "/": parserFiles,
      "/api/analyze": parserFiles,
    },
  },
};

export default nextConfig;
