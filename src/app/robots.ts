import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/about", "/auth/login", "/auth/signup"],
      disallow: ["/api/", "/admin/", "/doctor/", "/patient/", "/user/"],
    },
  };
}
