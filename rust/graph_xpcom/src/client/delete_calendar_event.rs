/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use std::sync::Arc;

use ms_graph_tb::paths::users::user_id::calendars::calendar_id::events::event_id;
use protocol_shared::{
    ServerType,
    client::DoOperation,
    safe_xpcom::{SafeExchangeSimpleOperationListener, UseLegacyFallback},
};

use crate::{client::XpComGraphClient, error::XpComGraphError};

struct DoDeleteCalendarEvent {
    calendar_id: String,
    event_id: String,
}

impl<ServerT: ServerType> DoOperation<XpComGraphClient<ServerT>, XpComGraphError>
    for DoDeleteCalendarEvent
{
    const NAME: &'static str = "delete calendar event";
    type Okay = ();
    type Listener = SafeExchangeSimpleOperationListener;

    async fn do_operation(
        &mut self,
        client: &XpComGraphClient<ServerT>,
    ) -> Result<Self::Okay, XpComGraphError> {
        let base_url = client.base_api_url()?.to_string();
        let request = event_id::Delete::new(
            base_url,
            client.user_id().clone(),
            self.calendar_id.clone(),
            self.event_id.clone(),
        );
        client.send_request(request, Default::default()).await?;

        Ok(())
    }

    fn into_success_arg(
        self,
        _ok: Self::Okay,
    ) -> <Self::Listener as protocol_shared::safe_xpcom::SafeListener>::OnSuccessArg {
        (std::iter::empty::<String>(), UseLegacyFallback::No).into()
    }

    fn into_failure_arg(
        self,
    ) -> <Self::Listener as protocol_shared::safe_xpcom::SafeListener>::OnFailureArg {
    }
}

impl<ServerT: ServerType> XpComGraphClient<ServerT> {
    /// Delete a calendar event.
    ///
    /// See <https://learn.microsoft.com/en-us/graph/api/event-delete>.
    pub(crate) async fn delete_calendar_event(
        self: Arc<XpComGraphClient<ServerT>>,
        calendar_id: String,
        event_id: String,
        listener: SafeExchangeSimpleOperationListener,
    ) {
        let operation = DoDeleteCalendarEvent {
            calendar_id,
            event_id,
        };
        operation.handle_operation(&self, &listener).await;
    }
}
