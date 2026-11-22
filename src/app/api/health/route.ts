import { catalogError, catalogJson, withCatalog } from "@/server/catalog";

export function GET(request: Request) {
  if (new URL(request.url).searchParams.size > 0) return catalogError(400);

  return withCatalog((database) => {
    database.prepare("SELECT id FROM programs LIMIT 1").get();
    return catalogJson({ status: "ok", database: "ok" });
  });
}
