//! Validate pruning scope before admitting shared service work.
use crate::{backend::Backend, dispatch::Params, protocol::Failure};
use serde_json::Value;
impl Backend {
    pub(crate) async fn prune(&self, p: Params<'_>, preview: bool) -> Result<Value, Failure> {
        let scope = p.text("scope")?;
        let (session_id, preview_id) = match (scope.as_str(), preview) {
            ("one", _) => {
                p.only(&["scope", "sessionId", "targetResolutionSeconds"])?;
                (Some(p.text("sessionId")?), None)
            }
            ("all", true) => {
                p.only(&["scope", "targetResolutionSeconds"])?;
                (None, None)
            }
            ("all", false) => {
                p.only(&["scope", "targetResolutionSeconds", "previewOperationId"])?;
                (None, Some(p.text("previewOperationId")?))
            }
            _ => return Err(Failure::InvalidRequest),
        };
        let resolution = p.number("targetResolutionSeconds")?;
        if !(1..=300).contains(&resolution) {
            return Err(Failure::InvalidRequest);
        }
        self.prune_service(
            session_id.as_deref(),
            preview_id.as_deref(),
            resolution,
            preview,
        )
        .await
    }
}
