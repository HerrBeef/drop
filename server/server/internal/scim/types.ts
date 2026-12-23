/**
 * SCIM 2.0 protocol types
 * @see https://datatracker.ietf.org/doc/html/rfc7643
 * @see https://datatracker.ietf.org/doc/html/rfc7644
 */

export const SCIM_SCHEMAS = {
  User: "urn:ietf:params:scim:schemas:core:2.0:User",
  Group: "urn:ietf:params:scim:schemas:core:2.0:Group",
  ListResponse: "urn:ietf:params:scim:api:messages:2.0:ListResponse",
  PatchOp: "urn:ietf:params:scim:api:messages:2.0:PatchOp",
  ServiceProviderConfig:
    "urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig",
  ResourceType: "urn:ietf:params:scim:schemas:core:2.0:ResourceType",
  Schema: "urn:ietf:params:scim:schemas:core:2.0:Schema",
  Error: "urn:ietf:params:scim:api:messages:2.0:Error",
} as const;

export interface ScimMeta {
  resourceType: string;
  created?: string;
  lastModified?: string;
  location?: string;
}

export interface ScimName {
  formatted?: string;
  givenName?: string;
  familyName?: string;
}

export interface ScimEmail {
  value: string;
  type?: string;
  primary?: boolean;
}

export interface ScimPhoto {
  value: string;
  type?: string;
}

export interface ScimGroupRef {
  value: string;
  display?: string;
  $ref?: string;
}

export interface ScimUser {
  schemas: string[];
  id: string;
  externalId?: string;
  userName: string;
  name?: ScimName;
  displayName?: string;
  emails?: ScimEmail[];
  photos?: ScimPhoto[];
  active: boolean;
  groups?: ScimGroupRef[];
  meta: ScimMeta;
}

export interface ScimGroupMember {
  value: string;
  display?: string;
  $ref?: string;
}

export interface ScimGroup {
  schemas: string[];
  id: string;
  displayName: string;
  members?: ScimGroupMember[];
  meta: ScimMeta;
}

export interface ScimListResponse<T> {
  schemas: string[];
  totalResults: number;
  itemsPerPage: number;
  startIndex: number;
  Resources: T[];
}

export interface ScimPatchOperation {
  op: "add" | "remove" | "replace";
  path?: string;
  value?: unknown;
}

export interface ScimPatchRequest {
  schemas: string[];
  Operations: ScimPatchOperation[];
}

export interface ScimError {
  schemas: string[];
  scimType?: string;
  detail?: string;
  status: string;
}

export interface ScimServiceProviderConfig {
  schemas: string[];
  documentationUri?: string;
  patch: { supported: boolean };
  bulk: { supported: boolean; maxOperations: number; maxPayloadSize: number };
  filter: { supported: boolean; maxResults: number };
  changePassword: { supported: boolean };
  sort: { supported: boolean };
  etag: { supported: boolean };
  authenticationSchemes: Array<{
    type: string;
    name: string;
    description: string;
    specUri?: string;
    documentationUri?: string;
  }>;
  meta: ScimMeta;
}

export interface ScimResourceType {
  schemas: string[];
  id: string;
  name: string;
  endpoint: string;
  description?: string;
  schema: string;
  schemaExtensions?: Array<{ schema: string; required: boolean }>;
  meta: ScimMeta;
}

export interface ScimSchemaAttribute {
  name: string;
  type: string;
  multiValued: boolean;
  description?: string;
  required: boolean;
  caseExact: boolean;
  mutability: string;
  returned: string;
  uniqueness?: string;
  referenceTypes?: string[];
  subAttributes?: ScimSchemaAttribute[];
}

export interface ScimSchema {
  schemas: string[];
  id: string;
  name: string;
  description?: string;
  attributes: ScimSchemaAttribute[];
  meta: ScimMeta;
}
