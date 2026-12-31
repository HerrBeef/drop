import prisma from "~/server/internal/db/database";
import objectHandler from "~/server/internal/objects";
import { defineDropTask } from "..";

type FieldReferenceMap = {
  [modelName: string]: {
    model: unknown; // Prisma model
    fields: string[]; // Fields that may contain IDs
    arrayFields: string[]; // Fields that are arrays that may contain IDs
  };
};

export default defineDropTask({
  buildId: () => `cleanup:objects:${Date.now()}`,
  name: "Cleanup Objects",
  acls: ["system:maintenance:read"],
  taskGroup: "cleanup:objects",
  async run({ progress, logger }) {
    logger.info("Cleaning unreferenced objects");

    // get all objects
    const objects = await objectHandler.listAll();
    logger.info(`searching for ${objects.length} objects`);
    progress(30);

    // find unreferenced objects
    const refMap = buildRefMap();
    logger.info("Building reference map");
    logger.info(
      `Found ${Object.keys(refMap).length} models with reference fields`,
    );
    logger.info("Searching for unreferenced objects");
    const unrefedObjects = await findUnreferencedStrings(objects, refMap);
    logger.info(`found ${unrefedObjects.length} Unreferenced objects`);
    // logger.info(unrefedObjects);
    progress(60);

    // remove objects
    const deletePromises: Promise<boolean>[] = [];
    for (const obj of unrefedObjects) {
      logger.info(`Deleting object ${obj}`);
      deletePromises.push(objectHandler.deleteAsSystem(obj));
    }
    await Promise.all(deletePromises);

    // Remove any possible leftover metadata
    await objectHandler.cleanupMetadata(logger);

    logger.info("Done");
    progress(100);
  },
});

/**
 * Builds a map of Prisma models and their fields that may contain object IDs
 * @returns
 */
function buildRefMap(): FieldReferenceMap {
  const tables = Object.keys(prisma).filter(
    (v) => !(v.startsWith("$") || v.startsWith("_") || v === "constructor"),
  );
  // type test = Prisma.ModelName
  // prisma.game.fields.mIconId.

  const result: FieldReferenceMap = {};

  for (const model of tables) {
    // @ts-expect-error can't get model to typematch key names
    const fields = Object.keys(prisma[model]["fields"]);

    const single = fields.filter((v) => v.toLowerCase().endsWith("objectid"));
    const array = fields.filter((v) => v.toLowerCase().endsWith("objectids"));

    result[model] = {
      // @ts-expect-error im not dealing with this
      model: prisma[model],
      fields: single,
      arrayFields: array,
    };
  }

  return result;
}

/**
 * Searches all models for any of the given ids in their fields.
 * Returns a Set of ids that are referenced.
 * @param ids
 * @param fieldRefMap
 * @returns
 */
async function findReferencedIds(
  ids: string[],
  fieldRefMap: FieldReferenceMap,
): Promise<Set<string>> {
  const referenced = new Set<string>();
  if (ids.length === 0) return referenced;

  for (const { model, fields, arrayFields } of Object.values(fieldRefMap)) {
    const singleFieldOrConditions = fields
      ? fields.map((field) => ({
          [field]: {
            in: ids,
          },
        }))
      : [];
    const arrayFieldOrConditions = arrayFields
      ? arrayFields.map((field) => ({
          [field]: {
            hasSome: ids,
          },
        }))
      : [];

    const allConditions = [
      ...singleFieldOrConditions,
      ...arrayFieldOrConditions,
    ];
    if (allConditions.length === 0) continue;

    const selectFields = [...(fields ?? []), ...(arrayFields ?? [])].reduce(
      (acc, field) => ({ ...acc, [field]: true }),
      {} as Record<string, boolean>,
    );

    // @ts-expect-error using unknown because im not typing this mess omg
    const found = await model.findMany({
      where: { OR: allConditions },
      select: selectFields,
    });

    if (!found || found.length === 0) continue;

    for (const row of found) {
      for (const field of fields ?? []) {
        const value = (row as Record<string, unknown>)[field];
        if (typeof value === "string" && ids.includes(value)) {
          referenced.add(value);
        }
      }
      for (const field of arrayFields ?? []) {
        const value = (row as Record<string, unknown>)[field];
        if (Array.isArray(value)) {
          for (const item of value) {
            if (typeof item === "string" && ids.includes(item)) {
              referenced.add(item);
            }
          }
        }
      }
    }
  }

  return referenced;
}

/**
 * Takes a list of objects and checks if they are referenced in any model fields
 * @param objects
 * @param fieldRefMap
 * @returns
 */
async function findUnreferencedStrings(
  objects: string[],
  fieldRefMap: FieldReferenceMap,
): Promise<string[]> {
  const referenced = await findReferencedIds(objects, fieldRefMap);
  return objects.filter((obj) => !referenced.has(obj));
}
