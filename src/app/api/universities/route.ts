import { catalogError, catalogJson, readSelectableUniversities, withCatalog } from "@/server/catalog";

export function GET(request: Request) {
  if (new URL(request.url).searchParams.size > 0) return catalogError(400);
  return withCatalog((database) => catalogJson(readSelectableUniversities(database)));
}
