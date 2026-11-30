/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// EDITS TO THIS FILE WILL BE OVERWRITTEN

#![doc = "Types related to RecurrenceRange.\n\nAuto-generated from [Microsoft OpenAPI metadata](https://github.com/microsoftgraph/msgraph-metadata/blob/master/openapi/v1.0/openapi.yaml) via `ms_graph_tb_extract openapi.yaml ms_graph_tb/`."]
use crate::Nullable;
use crate::types::recurrence_range_type::RecurrenceRangeType;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;
use strum::Display;
#[doc = r"Properties that can be selected from this type."]
#[derive(Copy, Clone, Debug, Display, PartialEq, Eq)]
#[strum(serialize_all = "camelCase")]
pub enum RecurrenceRangeSelection {
    EndDate,
    NumberOfOccurrences,
    RecurrenceTimeZone,
    StartDate,
    Type,
}
#[skip_serializing_none]
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct RecurrenceRange {
    #[doc = "The date to stop applying the recurrence pattern.\n\n Depending on the recurrence pattern of the event, the last occurrence of the meeting may not be this date. Required if type is endDate."]
    pub end_date: Option<Nullable<String>>,
    #[doc = "The number of times to repeat the event.\n\n Required and must be positive if type is numbered."]
    pub number_of_occurrences: Option<i32>,
    #[doc = "The recurrence range.\n\n The possible values are: endDate, noEnd, numbered. Required."]
    pub r#type: Option<RecurrenceRangeType>,
    #[doc = "Time zone for the startDate and endDate properties.\n\n Optional. If not specified, the time zone of the event is used."]
    pub recurrence_time_zone: Option<Nullable<String>>,
    #[doc = "The date to start applying the recurrence pattern.\n\n The first occurrence of the meeting may be this date or later, depending on the recurrence pattern of the event. Must be the same value as the start property of the recurring event. Required."]
    pub start_date: Option<Nullable<String>>,
}
