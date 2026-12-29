import { describe, expect, it } from "vitest";
import { SCIM_SCHEMAS } from "./types";
import type { ScimError, ScimListResponse, ScimPatchOperation } from "./types";

describe("SCIM protocol types", () => {
  it("defines the standard SCIM schema URNs", () => {
    expect(SCIM_SCHEMAS).toEqual({
      User: "urn:ietf:params:scim:schemas:core:2.0:User",
      Group: "urn:ietf:params:scim:schemas:core:2.0:Group",
      ListResponse: "urn:ietf:params:scim:api:messages:2.0:ListResponse",
      PatchOp: "urn:ietf:params:scim:api:messages:2.0:PatchOp",
      ServiceProviderConfig:
        "urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig",
      ResourceType: "urn:ietf:params:scim:schemas:core:2.0:ResourceType",
      Schema: "urn:ietf:params:scim:schemas:core:2.0:Schema",
      Error: "urn:ietf:params:scim:api:messages:2.0:Error",
    });
  });

  it("supports typed list, patch, and error payloads", () => {
    const list: ScimListResponse<{ id: string }> = {
      schemas: [SCIM_SCHEMAS.ListResponse],
      totalResults: 1,
      itemsPerPage: 1,
      startIndex: 1,
      Resources: [{ id: "one" }],
    };
    const patch: ScimPatchOperation = {
      op: "replace",
      path: "active",
      value: true,
    };
    const error: ScimError = {
      schemas: [SCIM_SCHEMAS.Error],
      scimType: "invalidValue",
      detail: "Invalid value",
      status: "400",
    };

    expect(list.Resources).toHaveLength(1);
    expect(patch.op).toBe("replace");
    expect(error.status).toBe("400");
  });
});
