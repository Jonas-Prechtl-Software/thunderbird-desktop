/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// EDITS TO THIS FILE WILL BE OVERWRITTEN

#![doc = "Types related to Location.\n\nAuto-generated from [Microsoft OpenAPI metadata](https://github.com/microsoftgraph/msgraph-metadata/blob/master/openapi/v1.0/openapi.yaml) via `ms_graph_tb_extract openapi.yaml ms_graph_tb/`."]
use crate::Nullable;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;
use strum::Display;
#[doc = r"Properties that can be selected from this type."]
#[derive(Copy, Clone, Debug, Display, PartialEq, Eq)]
#[strum(serialize_all = "camelCase")]
pub enum LocationSelection {
    DisplayName,
    LocationEmailAddress,
    LocationUri,
    UniqueId,
}
#[skip_serializing_none]
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Location {
    #[doc = "The name associated with the location."]
    pub display_name: Option<Nullable<String>>,
    #[doc = "Optional email address of the location."]
    pub location_email_address: Option<Nullable<String>>,
    #[doc = "Optional URI representing the location."]
    pub location_uri: Option<Nullable<String>>,
    #[doc = "For internal use only."]
    pub unique_id: Option<Nullable<String>>,
}
