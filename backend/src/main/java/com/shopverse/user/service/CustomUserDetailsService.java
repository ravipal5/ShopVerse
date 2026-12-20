package com.shopverse.user.service;

import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class CustomUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;

    public CustomUserDetailsService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String identifier) throws UsernameNotFoundException {

        User user = (identifier.startsWith("+91")
                        ? userRepository.findByMobile(identifier)
                        : userRepository.findByEmailIgnoreCase(identifier.trim()))
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));

        return new AccountPrincipal(user);
    }
}
