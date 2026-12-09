import nbt from "prismarine-nbt";

/**
 * Builds an `.mcstructure` (little-endian, uncompressed NBT) filled with a single block.
 * Used to generate the empty "arena" structures GameTests are placed into.
 */
export function createFilledStructure(size: [number, number, number], blockName = "minecraft:air"): Buffer {
  const volume = size[0] * size[1] * size[2];
  const root = {
    type: "compound",
    name: "",
    value: {
      format_version: { type: "int", value: 1 },
      size: { type: "list", value: { type: "int", value: size } },
      structure_world_origin: { type: "list", value: { type: "int", value: [0, 0, 0] } },
      structure: {
        type: "compound",
        value: {
          // Layer 0: primary blocks (palette index), layer 1: waterlogged layer (-1 = none).
          block_indices: {
            type: "list",
            value: {
              type: "list",
              value: [
                { type: "int", value: new Array<number>(volume).fill(0) },
                { type: "int", value: new Array<number>(volume).fill(-1) },
              ],
            },
          },
          entities: { type: "list", value: { type: "compound", value: [] } },
          palette: {
            type: "compound",
            value: {
              default: {
                type: "compound",
                value: {
                  block_palette: {
                    type: "list",
                    value: {
                      type: "compound",
                      value: [
                        {
                          name: { type: "string", value: blockName },
                          states: { type: "compound", value: {} },
                          version: { type: "int", value: 18168865 },
                        },
                      ],
                    },
                  },
                  block_position_data: { type: "compound", value: {} },
                },
              },
            },
          },
        },
      },
    },
  } as unknown as nbt.NBT;
  return nbt.writeUncompressed(root, "little");
}
