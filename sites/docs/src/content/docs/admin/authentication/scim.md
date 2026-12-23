---
title: SCIM Provisioning
---

SCIM (System for Cross-domain Identity Management) allows your identity provider to automatically provision and deprovision user accounts in Headwater. This pairs well with OIDC for enterprise deployments — users are created/updated/removed by the IdP, and sign in via OIDC.

## Setup

1. **Create a System API token** in the admin settings page with the `scim:read` and `scim:write` ACLs.
2. **Configure your identity provider** with:
   - **Base URL**: `$EXTERNAL_URL/scim/v2`
   - **Bearer Token**: the token value from step 1

No additional environment variables are required.

## Supported Endpoints

| Endpoint | Methods | Description |
| --- | --- | --- |
| `/scim/v2/ServiceProviderConfig` | `GET` | Server capabilities |
| `/scim/v2/Schemas` | `GET` | Schema definitions |
| `/scim/v2/ResourceTypes` | `GET` | Resource type definitions |
| `/scim/v2/Users` | `GET`, `POST` | List and create users |
| `/scim/v2/Users/:id` | `GET`, `PUT`, `PATCH`, `DELETE` | Manage a single user |
| `/scim/v2/Groups` | `GET`, `POST` | List and create groups |
| `/scim/v2/Groups/:id` | `GET`, `PUT`, `PATCH`, `DELETE` | Manage a single group |

## Attribute Mapping

### Users

| SCIM Attribute | Headwater Field |
| --- | --- |
| `userName` | `username` |
| `externalId` | `externalId` (IdP-side identifier) |
| `displayName` / `name.formatted` | `displayName` |
| `emails[0].value` | `email` |
| `active` | `enabled` |
| `groups` | Group memberships (read-only) |

### Groups

| SCIM Attribute | Headwater Field |
| --- | --- |
| `displayName` | Group name |
| `members[].value` | User `externalId` or internal ID |

## Behavior Notes

- **User deletion** is a hard delete — the user and all associated data are removed. Sessions are revoked first.
- **User deactivation** (`active: false` via PATCH/PUT) disables the account and revokes all sessions without deleting data.
- **Group membership** on user provisioning only assigns to existing groups (matching OIDC behavior). Use the Groups endpoints to create and manage groups.
- **Filtering** supports `userName eq "..."` and `externalId eq "..."` on Users, and `displayName eq "..."` on Groups.
- **Pagination** supports `startIndex` and `count` query parameters (max 100 per page).
