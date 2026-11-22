import { programsQuerySchema } from "@/contracts/schemas";
import { catalogError, catalogJson, readPrograms, withCatalog } from "@/server/catalog";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.size !== 1) return catalogError(400);
  const query = programsQuerySchema.safeParse(Object.fromEntries(params));
  if (!query.success) return catalogError(400);

  return withCatalog((database) => catalogJson(readPrograms(database, query.data.universityId)));
}
