use serde::Serialize;
use std::time::Duration;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogResult {
    pub model: String,
    pub manufacturer: String,
    pub provider: String,
    pub url: String,
    pub status: String,
    pub matched_model: bool,
    pub verified_package: bool,
    pub message: String,
}

fn sanitized_model(model: &str) -> Result<String, String> {
    let value = model.trim().to_ascii_uppercase();
    if value.len() < 3 || value.len() > 45 ||
        !value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Exact device model unavailable or invalid; cannot search firmware safely".into());
    }
    Ok(value)
}

#[tauri::command]
pub async fn search_device_firmware(model: String, manufacturer: String) -> Result<Vec<CatalogResult>, String> {
    let model = sanitized_model(&model)?;
    let maker = manufacturer.trim().to_ascii_lowercase();
    let client = reqwest::Client::builder().timeout(Duration::from_secs(12))
        .build().map_err(|e| e.to_string())?;
    if maker.contains("samsung") && model.starts_with("SM-") {
        let url = format!("https://samfw.com/firmware/{model}");
        let result = client.get(&url).send().await;
        let status = match result {
            Ok(r) if r.status().is_success() => "catalog-page-available",
            Ok(r) if r.status().as_u16() == 403 => "provider-requires-browser",
            Ok(_) => "provider-unavailable",
            Err(_) => "provider-unreachable",
        };
        return Ok(vec![CatalogResult {
            model, manufacturer, provider: "SamFW firmware catalog".into(), url,
            status: status.into(), matched_model: true, verified_package: false,
            message: "Model-specific catalog page only. Carrier CSC, binary revision, package signature, and region are NOT verified. Review listings in your browser.".into(),
        }]);
    }
    if maker.contains("google") {
        let url = "https://developers.google.com/android/images".to_string();
        let response = client.get(&url).send().await.map_err(|e| format!("Official Google catalog unavailable: {e}"))?;
        if !response.status().is_success() {
            return Err(format!("Official Google catalog returned {}", response.status()));
        }
        let page = response.text().await.map_err(|e| format!("Cannot read catalog: {e}"))?;
        // A rendered OEM site is not an authenticated manifest; only confirm the model appears.
        let matched = page.to_ascii_lowercase().contains(&model.to_ascii_lowercase());
        return Ok(vec![CatalogResult {
            model, manufacturer, provider: "Google official factory image catalog".into(),
            url, status: if matched { "model-in-catalog" } else { "model-not-confirmed" }.into(),
            matched_model: matched, verified_package: false,
            message: "Official catalog reachable. Select the exact device image and check its full checksum, revision and update instructions before any write.".into(),
        }]);
    }
    Ok(vec![CatalogResult {
        model, manufacturer, provider: "OEM firmware source not configured".into(),
        url: "".into(), status: "no-supported-provider".into(),
        matched_model: false, verified_package: false,
        message: "No trustworthy automated catalog adapter is configured for this exact device. No firmware match claimed.".into(),
    }])
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_untrusted_model_strings() {
        assert!(sanitized_model("../test").is_err());
        assert!(sanitized_model("SM-S911U").is_ok());
        assert!(sanitized_model(" ").is_err());
    }
}
