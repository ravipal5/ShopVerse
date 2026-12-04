package com.shopverse.recommendation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.math.BigDecimal;
import java.util.List;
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
}
