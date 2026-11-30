/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// EDITS TO THIS FILE WILL BE OVERWRITTEN

#![doc = "Types related to RecurrencePattern.\n\nAuto-generated from [Microsoft OpenAPI metadata](https://github.com/microsoftgraph/msgraph-metadata/blob/master/openapi/v1.0/openapi.yaml) via `ms_graph_tb_extract openapi.yaml ms_graph_tb/`."]
use crate::types::day_of_week::DayOfWeek;
use crate::types::recurrence_pattern_type::RecurrencePatternType;
use crate::types::week_index::WeekIndex;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;
use strum::Display;
#[doc = r"Properties that can be selected from this type."]
#[derive(Copy, Clone, Debug, Display, PartialEq, Eq)]
#[strum(serialize_all = "camelCase")]
pub enum RecurrencePatternSelection {
    DayOfMonth,
    DaysOfWeek,
    FirstDayOfWeek,
    Index,
    Interval,
    Month,
    Type,
}
#[skip_serializing_none]
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct RecurrencePattern {
    #[doc = "The day of the month on which the event occurs.\n\n Required if type is absoluteMonthly or absoluteYearly."]
    pub day_of_month: Option<i32>,
    #[doc = "A collection of the days of the week on which the event occurs.\n\n The possible values are: sunday, monday, tuesday, wednesday, thursday, friday, saturday. If type is relativeMonthly or relativeYearly, and daysOfWeek specifies more than one day, the event falls on the first day that satisfies the pattern.  Required if type is weekly, relativeMonthly, or relativeYearly."]
    pub days_of_week: Option<Vec<DayOfWeek>>,
    #[doc = "The first day of the week.\n\n The possible values are: sunday, monday, tuesday, wednesday, thursday, friday, saturday. Default is sunday. Required if type is weekly."]
    pub first_day_of_week: Option<DayOfWeek>,
    #[doc = "Specifies on which instance of the allowed days specified in daysOfWeek the event occurs, counted from the first instance in the month.\n\n The possible values are: first, second, third, fourth, last. Default is first. Optional and used if type is relativeMonthly or relativeYearly."]
    pub index: Option<WeekIndex>,
    #[doc = "The number of units between occurrences, where units can be in days, weeks, months, or years, depending on the type.\n\n Required."]
    pub interval: Option<i32>,
    #[doc = "The month in which the event occurs.\n\n  This is a number from 1 to 12."]
    pub month: Option<i32>,
    #[doc = "The recurrence pattern type: daily, weekly, absoluteMonthly, relativeMonthly, absoluteYearly, relativeYearly.\n\n Required. For more information, see values of type property."]
    pub r#type: Option<RecurrencePatternType>,
}
