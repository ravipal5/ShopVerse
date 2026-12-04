package com.shopverse.recommendation;

import java.util.Locale;
import java.util.regex.Pattern;

public enum PhoneFeature {
    OLED_DISPLAY("OLED or AMOLED display", "amoled|oled", "amoled|oled"),
    FACE_UNLOCK("Face unlock", "face id|facial recognition", "face id|face unlock|facial recognition|unlock with (?:my |your )?face"),
    IN_DISPLAY_FINGERPRINT("In-display fingerprint reader", "in display fingerprint",
        "in display fingerprint|under screen fingerprint|fingerprint (?:scanner|reader) (?:under|in) (?:the )?(?:screen|display)"),
    DUAL_CAMERA("Dual-camera setup", "dual camera", "dual camera|two cameras|two (?:rear|back) cameras");

    public static final String CATEGORY = "smartphones";

    private final String label;
    private final Pattern catalog;
    private final Pattern intent;
    private final Pattern exclusions;
    private final Pattern intentExclusions;

    PhoneFeature(String label, String catalog, String intent) {
        this.label = label;
        this.catalog = phrase(catalog);
        this.intent = phrase(intent);
        this.exclusions = phrase("(?:no|not|without|lacks|lack of) (?:(?:an?|the|support for) )?(?:" + catalog + ")");
        this.intentExclusions = phrase("(?:no|not|without) (?:(?:an?|the) )?(?:" + intent + ")");
    }

    public String label() {
        return label;
    }

    public boolean documentedIn(String description) {
        String text = normalize(description);
        return catalog.matcher(text).find() && !exclusions.matcher(text).find();
    }

    public boolean requestedIn(String query) {
        return intent.matcher(normalize(query)).find() && !excludedIn(query);
    }

    public boolean excludedIn(String query) {
        return intentExclusions.matcher(normalize(query)).find();
    }

    private static Pattern phrase(String alternatives) {
        return Pattern.compile("\\b(?:" + alternatives + ")\\b");
    }

    private static String normalize(String text) {
        return text == null ? "" : text.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+", " ");
    }
}
