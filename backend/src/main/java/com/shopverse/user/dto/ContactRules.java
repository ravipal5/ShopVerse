package com.shopverse.user.dto;

public final class ContactRules {
    private ContactRules() {}

    public static final String EMAIL = "(?i)[^\\s@]+@(?:gmail\\.com|outlook\\.com)";
    public static final String EMAIL_MESSAGE = "Use a Gmail or Outlook email address.";
    public static final String MOBILE = "[0-9]{10}";
    public static final String MOBILE_MESSAGE = "Enter exactly 10 mobile digits.";

    public static String indianNumber(String digits) {
        return "+91" + digits;
    }
}
