/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// EDITS TO THIS FILE WILL BE OVERWRITTEN

#![doc = "Provides operations to manage the events property of the microsoft.graph.calendar entity.\n\nAuto-generated from [Microsoft OpenAPI metadata](https://github.com/microsoftgraph/msgraph-metadata/blob/master/openapi/v1.0/openapi.yaml) via `ms_graph_tb_extract openapi.yaml ms_graph_tb/`."]
use crate::odata::{ExpansionList, Selection};
use crate::types::event::{Event, EventExpand, EventSelection};
use crate::{Error, Expand, Operation, OperationBody, Select};
use form_urlencoded::Serializer;
use http::method::Method;
#[derive(Debug)]
struct TemplateExpressions {
    endpoint: String,
    user_id: String,
    calendar_id: String,
    event_id: String,
}
fn format_path(template_expressions: &TemplateExpressions) -> String {
    let TemplateExpressions {
        endpoint,
        user_id,
        calendar_id,
        event_id,
    } = template_expressions;
    let endpoint = endpoint.trim_end_matches('/');
    format!("{endpoint}/users/{user_id}/calendars/{calendar_id}/events/{event_id}")
}
#[doc = "Get events from users\n\nThe events in the calendar. Navigation property. Read-only."]
#[derive(Debug)]
pub struct Get {
    template_expressions: TemplateExpressions,
    selection: Selection<EventSelection>,
    expansion: ExpansionList<EventExpand>,
}
impl Get {
    #[must_use]
    pub fn new(endpoint: String, user_id: String, calendar_id: String, event_id: String) -> Self {
        Self {
            template_expressions: TemplateExpressions {
                endpoint,
                user_id,
                calendar_id,
                event_id,
            },
            selection: Selection::default(),
            expansion: ExpansionList::default(),
        }
    }
}
impl Operation for Get {
    const METHOD: Method = Method::GET;
    type Response = Event;
    fn build_request(self) -> Result<http::Request<Vec<u8>>, Error> {
        let mut params = Serializer::new(String::new());
        if let Some((select, selection)) = self.selection.pair() {
            params.append_pair(select, &selection);
        }
        if let Some((expand, expansion)) = self.expansion.pair() {
            params.append_pair(expand, &expansion);
        }
        let params = params.finish();
        let path = format_path(&self.template_expressions);
        let uri = if params.is_empty() {
            path.parse::<http::uri::Uri>().unwrap()
        } else {
            format!("{path}?{params}")
                .parse::<http::uri::Uri>()
                .unwrap()
        };
        let request = http::Request::builder().uri(uri).method(Self::METHOD);
        let request = request.body(vec![])?;
        Ok(request)
    }
}
impl Select for Get {
    type Properties = EventSelection;
    fn select<P: IntoIterator<Item = Self::Properties>>(&mut self, properties: P) {
        self.selection.select(properties);
    }
    fn extend_selection<P: IntoIterator<Item = Self::Properties>>(&mut self, properties: P) {
        self.selection.extend(properties);
    }
}
impl Expand for Get {
    type Properties = EventExpand;
    fn expand<P: IntoIterator<Item = Self::Properties>>(&mut self, properties: P) {
        self.expansion.expand(properties);
    }
    fn extend_expand<P: IntoIterator<Item = Self::Properties>>(&mut self, properties: P) {
        self.expansion.extend(properties);
    }
}
#[doc = "Update the navigation property events in users"]
#[derive(Debug)]
pub struct Patch {
    template_expressions: TemplateExpressions,
    body: OperationBody<Event>,
    selection: Selection<EventSelection>,
}
impl Patch {
    #[must_use]
    pub fn new(
        endpoint: String,
        user_id: String,
        calendar_id: String,
        event_id: String,
        body: OperationBody<Event>,
    ) -> Self {
        Self {
            template_expressions: TemplateExpressions {
                endpoint,
                user_id,
                calendar_id,
                event_id,
            },
            body,
            selection: Selection::default(),
        }
    }
}
impl Operation for Patch {
    const METHOD: Method = Method::PATCH;
    type Response = Event;
    fn build_request(self) -> Result<http::Request<Vec<u8>>, Error> {
        let mut params = Serializer::new(String::new());
        if let Some((select, selection)) = self.selection.pair() {
            params.append_pair(select, &selection);
        }
        let params = params.finish();
        let path = format_path(&self.template_expressions);
        let uri = if params.is_empty() {
            path.parse::<http::uri::Uri>().unwrap()
        } else {
            format!("{path}?{params}")
                .parse::<http::uri::Uri>()
                .unwrap()
        };
        let (body, content_type) = match self.body {
            OperationBody::JSON(body) => {
                (serde_json::to_vec(&body)?, String::from("application/json"))
            }
            OperationBody::Other { body, content_type } => (body, content_type),
        };
        let request = http::Request::builder()
            .uri(uri)
            .method(Self::METHOD)
            .header("Content-Type", content_type);
        let request = request.body(body)?;
        Ok(request)
    }
}
impl Select for Patch {
    type Properties = EventSelection;
    fn select<P: IntoIterator<Item = Self::Properties>>(&mut self, properties: P) {
        self.selection.select(properties);
    }
    fn extend_selection<P: IntoIterator<Item = Self::Properties>>(&mut self, properties: P) {
        self.selection.extend(properties);
    }
}
#[doc = "Delete navigation property events for users"]
#[derive(Debug)]
pub struct Delete {
    template_expressions: TemplateExpressions,
}
impl Delete {
    #[must_use]
    pub fn new(endpoint: String, user_id: String, calendar_id: String, event_id: String) -> Self {
        Self {
            template_expressions: TemplateExpressions {
                endpoint,
                user_id,
                calendar_id,
                event_id,
            },
        }
    }
}
impl Operation for Delete {
    const METHOD: Method = Method::DELETE;
    type Response = ();
    fn build_request(self) -> Result<http::Request<Vec<u8>>, Error> {
        let uri = format_path(&self.template_expressions)
            .parse::<http::uri::Uri>()
            .unwrap();
        let request = http::Request::builder().uri(uri).method(Self::METHOD);
        let request = request.body(vec![])?;
        Ok(request)
    }
}
