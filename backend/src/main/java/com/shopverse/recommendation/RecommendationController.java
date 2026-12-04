package com.shopverse.recommendation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import com.shopverse.user.service.AccountPrincipal;

import java.security.Principal;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
public class RecommendationController {
    private final RecommendationService recommendations;

    public RecommendationController(RecommendationService recommendations) {
        this.recommendations = recommendations;
    }

    @GetMapping("/api/recommendations")
    public ResponseEntity<RecommendationService.Recommendations> list(Principal principal) {
        String email = principal == null ? null : principal.getName();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(recommendations.recommend(email));
    }

    @PostMapping("/api/product-interactions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void record(Principal principal, @Valid @RequestBody InteractionRequest request) {
        recommendations.recordInteraction(principal.getName(), request.productId(), request.type());
    }

    @PostMapping("/api/shopping-searches")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void search(@AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody SearchRequest request) {
        requireAccount(principal, request.accountId());
        recommendations.recordSearch(principal.accountId(), request.category(), request.query(), request.budget(),
            request.minimumPrice(), request.filters());
    }

    @PutMapping("/api/recommendations/dismissals/{productId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void dismiss(@AuthenticationPrincipal AccountPrincipal principal,
                        @PathVariable @Positive Long productId, @Valid @RequestBody DismissalRequest request) {
        requireAccount(principal, request.accountId());
        recommendations.setDismissed(principal.accountId(), productId, request.dismissed());
    }

    private void requireAccount(AccountPrincipal principal, Long accountId) {
        if (!principal.accountId().equals(accountId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Your sign-in session changed.");
        }
    }

    @PutMapping("/api/recommendations/interests/budget")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateBudget(@AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody BudgetRequest request) {
        requireAccount(principal, request.accountId());
        recommendations.updateInterestBudget(principal.accountId(), request.category(), request.minimumPrice(), request.budget());
    }

    @GetMapping("/api/product-finder")
    public ResponseEntity<List<RecommendationService.ProductMatch>> find(
            Principal principal,
            @RequestParam(defaultValue = "") @Size(max = 255) String category,
            @RequestParam(required = false) @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal budget,
            @RequestParam(required = false) @Size(max = 160) String query,
            @RequestParam(required = false) Set<PhoneFeature> required,
            @RequestParam(defaultValue = "false") boolean personalize) {
        String email = personalize && principal != null ? principal.getName() : null;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(recommendations.findMatches(category, budget, query, required == null ? Set.of() : required, email));
    }

    public record InteractionRequest(@NotNull @Positive Long productId, @NotNull ProductInteraction.Type type) {}
    public record SearchRequest(@NotNull @Positive Long accountId, @NotBlank @Size(max = 255) String category,
                                @NotNull @Size(max = 160) String query,
                                @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal budget,
                                @DecimalMin("0.00") @Digits(integer = 8, fraction = 2) BigDecimal minimumPrice,
                                @Size(max = 8) Map<@Size(max = 16) String, @NotNull @Size(max = 200)
                                    List<@NotBlank @Size(max = 120) String>> filters) {}
    public record DismissalRequest(@NotNull @Positive Long accountId, @NotNull Boolean dismissed) {}
    public record BudgetRequest(@NotNull @Positive Long accountId, @NotBlank @Size(max = 255) String category,
                                @DecimalMin("0.00") @Digits(integer = 8, fraction = 2) BigDecimal minimumPrice,
                                @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal budget) {}
}
