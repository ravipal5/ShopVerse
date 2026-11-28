package com.shopverse.user.service;

import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import java.util.List;

public final class AccountPrincipal extends User {
    private final Long accountId;
    private final String credentialStamp;

    public AccountPrincipal(com.shopverse.user.entity.User account) {
        super(account.getEmail(), account.getPasswordHash(), List.of(new SimpleGrantedAuthority("ROLE_USER")));
        accountId = account.getId();
        credentialStamp = account.getCredentialStamp();
    }

    public Long accountId() { return accountId; }
    public String credentialStamp() { return credentialStamp; }
}
