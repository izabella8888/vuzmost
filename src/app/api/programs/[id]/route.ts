import { programParamsSchema } from "@/contracts/schemas";
import { catalogError, catalogJson, readProgram, withCatalog } from "@/server/catalog";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (new URL(request.url).searchParams.size > 0) return catalogError(400);
  const params = programParamsSchema.safeParse(await context.params);
  if (!params.success) return catalogError(400);

  return withCatalog((database) => {
    const details = readProgram(database, params.data.id);
    return details ? catalogJson(details) : catalogError(404);
  });
}
